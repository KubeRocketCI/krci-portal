import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { branchGetInputSchema, branchObjectSchema, type BranchObject } from "../../../../schemas/branch.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { toPublicApiError, withAccess } from "../../../pipelineRun/apiErrors.js";
import { defaultNamespace } from "../../../pipelineRun/defaultNamespace.js";
import { findCodebaseBranch } from "../../../pipelineRun/lookup.js";
import { readProject } from "../../../project/read.js";
import { toBranchObject } from "../../object.js";

export const branchGetProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/projects/{project}/branches/{branch}",
      protect: true,
      tags: ["branch"],
      summary: "Read one Branch of a Project by its Git branch name",
      errorResponses: [400, 401, 403, 404, 409, 500],
    },
  })
  .input(branchGetInputSchema)
  .output(branchObjectSchema)
  .query(async ({ input, ctx }): Promise<BranchObject> => {
    try {
      const { project, branch } = input;
      const namespace = input.namespace ?? defaultNamespace();
      const k8sClient = getInitializedK8sClient(ctx);
      const codebase = await readProject(k8sClient, namespace, project);
      // The Kubernetes verb is `list`: the name of a CodebaseBranch resource is not the Git branch name.
      const codebaseBranch = await withAccess("Branches", "list", namespace, () =>
        findCodebaseBranch(k8sClient, namespace, project, branch)
      );
      return toBranchObject(codebaseBranch, codebase, ctx.portalUrl);
    } catch (error) {
      throw toPublicApiError(error, ctx, "Branch read refused");
    }
  });
