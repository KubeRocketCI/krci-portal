import type { CodebaseBranch } from "@my-project/shared";
import { z } from "@my-project/shared";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { branchListInputSchema, branchListSchema, type BranchList } from "../../../../schemas/branch.js";
import { collectionPager, type CollectionOrder } from "../../../../utils/collection/index.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { toPublicApiError, withAccess } from "../../../pipelineRun/apiErrors.js";
import { defaultNamespace } from "../../../pipelineRun/defaultNamespace.js";
import { listProjectBranches } from "../../../pipelineRun/lookup.js";
import { readProject } from "../../../project/read.js";
import { toBranchObject } from "../../object.js";

const BRANCHES: CollectionOrder<CodebaseBranch, [string]> = {
  collection: "branches",
  // No `.max()`: the CRD sets no limit on `spec.branchName`; a limit refuses the cursor of a longer name.
  sortKey: { schema: z.tuple([z.string()]), of: ({ spec }) => [spec.branchName] },
};

export const branchListProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/projects/{project}/branches",
      protect: true,
      tags: ["branch"],
      summary: "List the Branches of a Project, sorted by the Git branch name",
      errorResponses: [400, 401, 403, 404, 500],
    },
  })
  .input(branchListInputSchema)
  .output(branchListSchema)
  .query(async ({ input, ctx }): Promise<BranchList> => {
    try {
      const { project, limit, cursor } = input;
      const namespace = input.namespace ?? defaultNamespace();
      const pager = collectionPager(BRANCHES, { limit, cursor }, { namespace, project });

      const k8sClient = getInitializedK8sClient(ctx);
      const codebase = await readProject(k8sClient, namespace, project);
      const codebaseBranches = await withAccess("Branches", "list", namespace, () =>
        listProjectBranches(k8sClient, namespace, project)
      );
      const { rows, nextCursor } = pager.pageOf(codebaseBranches);
      return { items: rows.map((row) => toBranchObject(row, codebase, ctx.portalUrl)), nextCursor };
    } catch (error) {
      throw toPublicApiError(error, ctx, "Branch list refused");
    }
  });
