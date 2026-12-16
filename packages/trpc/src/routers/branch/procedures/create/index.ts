import {
  createCodebaseBranchDraftObject,
  getGitBranchNameViolation,
  k8sCodebaseBranchConfig,
  type CodebaseBranch,
} from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { branchCreateInputSchema, branchObjectSchema, type BranchObject } from "../../../../schemas/branch.js";
import { invalidInputError, validationCause } from "../../../../utils/restErrorReason/index.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { assertAccess, toPublicApiError, withAccess } from "../../../pipelineRun/apiErrors.js";
import { defaultNamespace } from "../../../pipelineRun/defaultNamespace.js";
import { listProjectBranches } from "../../../pipelineRun/lookup.js";
import { readProject } from "../../../project/read.js";
import { toBranchObject } from "../../object.js";

export const branchCreateProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "POST",
      path: "/v1/projects/{project}/branches",
      protect: true,
      tags: ["branch"],
      summary: "Create a Branch of a Project",
      description:
        "Answers 201 with the Branch object. The Branch is not available at once: read it until `available` is true. " +
        "The call does not wait. " +
        "A Git branch name that no Branch of the Project has is created, also when the Git repository already has the Git branch. " +
        "The check for a Branch with the same Git branch name and the create are two steps: " +
        "two simultaneous creates of one name can both pass.",
      errorResponses: [400, 401, 403, 404, 409, 500],
    },
    successStatus: 201,
  })
  .input(branchCreateInputSchema)
  .output(branchObjectSchema)
  .mutation(async ({ input, ctx }): Promise<BranchObject> => {
    try {
      const { project, name } = input;
      const namespace = defaultNamespace();
      const k8sClient = getInitializedK8sClient(ctx);

      // Runs before the reads: no create access gives permission_denied, not a 403 of a Project read.
      await assertAccess(k8sClient, k8sCodebaseBranchConfig, "Branches", "create", namespace);

      const codebase = await readProject(k8sClient, namespace, project);

      const violation = getGitBranchNameViolation(name);
      if (violation) throw invalidInputError("name", violation.rule, violation.message);

      // The Kubernetes verb is `list`: the name of a CodebaseBranch resource is not the Git branch name.
      const branches = await withAccess("Branches", "list", namespace, () =>
        listProjectBranches(k8sClient, namespace, project)
      );
      if (branches.some((branch) => branch.spec.branchName === name)) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `branch '${name}' of codebase '${project}' already exists`,
          cause: validationCause("branch_exists", { project, branch: name }),
        });
      }

      // An empty `fromCommit`: the operator starts from the tip of the default branch of the Project, checks no
      // reference, and skips the Git create when the Git branch exists.
      const draft = createCodebaseBranchDraftObject({
        codebase: project,
        branchName: name,
        fromCommit: "",
        release: false,
      });
      const created = await withAccess(
        "Branches",
        "create",
        namespace,
        () => k8sClient.createResource(k8sCodebaseBranchConfig, namespace, draft) as Promise<CodebaseBranch>
      );

      return toBranchObject(created, codebase, ctx.portalUrl);
    } catch (error) {
      throw toPublicApiError(error, ctx, "Branch create refused");
    }
  });
