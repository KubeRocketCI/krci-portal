import { z, type Codebase, type CodebaseBranch } from "@my-project/shared";
import { PipelineRunFacade, requestFaultLog } from "../../../../facades/pipelineRun/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { branchFindInputSchema, branchFindSchema, type BranchFind } from "../../../../schemas/branch.js";
import { collectionPager, type CollectionOrder } from "../../../../utils/collection/index.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { toPublicApiError, withAccess } from "../../../pipelineRun/apiErrors.js";
import { defaultNamespace } from "../../../pipelineRun/defaultNamespace.js";
import { listBranchesByGitName } from "../../../pipelineRun/lookup.js";
import { listProjects } from "../../../project/read.js";
import { toBranchObject } from "../../object.js";

type Row = CodebaseBranch & { codebase: Codebase };

const BRANCHES_BY_NAME: CollectionOrder<Row, [string]> = {
  collection: "branches-by-name",
  // No `.max()`: the CRD sets no limit on `spec.codebaseName`; a limit refuses the cursor of a longer name.
  sortKey: { schema: z.tuple([z.string()]), of: ({ spec }) => [spec.codebaseName] },
};

export const branchFindProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/branches",
      protect: true,
      tags: ["branch"],
      summary: "Find the Branches of every Project that have one Git branch name, sorted by Project name",
      description:
        "`lastBuildRun` is the newest Build run of the Branch, live or archived. " +
        "The call needs the `list` right on Projects, Branches and PipelineRuns. " +
        "A live run also needs the `get` right on PipelineRuns, and the `list` right on TaskRuns when it failed or has no commit annotation.",
      errorResponses: [400, 401, 403, 500],
    },
  })
  .input(branchFindInputSchema)
  .output(branchFindSchema)
  .query(async ({ input, ctx }): Promise<BranchFind> => {
    try {
      const { name, limit, cursor } = input;
      const namespace = input.namespace ?? defaultNamespace();
      const pager = collectionPager(BRANCHES_BY_NAME, { limit, cursor }, { namespace, name });

      const k8sClient = getInitializedK8sClient(ctx);
      const codebases = await listProjects(k8sClient, namespace);
      const codebaseBranches = await withAccess("Branches", "list", namespace, () =>
        listBranchesByGitName(k8sClient, namespace, name)
      );
      const projects = new Map(codebases.map((codebase) => [codebase.metadata.name, codebase]));
      const rows = codebaseBranches.flatMap((codebaseBranch): Row[] => {
        const codebase = projects.get(codebaseBranch.spec.codebaseName);
        return codebase ? [{ ...codebaseBranch, codebase }] : [];
      });

      const { rows: page, nextCursor } = pager.pageOf(rows);
      const facade = new PipelineRunFacade(k8sClient, ctx.portalUrl, requestFaultLog(ctx));
      const { runs, archive } = await facade.readLastBuildRuns(
        namespace,
        page.map((row) => row.metadata.name)
      );
      return {
        items: page.map((row) => ({
          ...toBranchObject(row, row.codebase, ctx.portalUrl),
          lastBuildRun: runs.get(row.metadata.name) ?? null,
        })),
        nextCursor,
        archive,
      };
    } catch (error) {
      throw toPublicApiError(error, ctx, "Branch find refused");
    }
  });
