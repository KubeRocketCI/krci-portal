import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { projectGetInputSchema, projectObjectSchema, type ProjectObject } from "../../../../schemas/project.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { toPublicApiError, withAccess } from "../../../pipelineRun/apiErrors.js";
import { defaultNamespace } from "../../../pipelineRun/defaultNamespace.js";
import { getCodebase } from "../../../pipelineRun/lookup.js";
import { toProjectObject } from "../../object.js";

export const projectGetProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/projects/{project}",
      protect: true,
      tags: ["project"],
      summary: "Read one Project by its name",
      errorResponses: [400, 401, 403, 404, 500],
    },
  })
  .input(projectGetInputSchema)
  .output(projectObjectSchema)
  .query(async ({ input, ctx }): Promise<ProjectObject> => {
    try {
      const namespace = input.namespace ?? defaultNamespace();
      const k8sClient = getInitializedK8sClient(ctx);
      const codebase = await withAccess("Projects", "get", namespace, () =>
        getCodebase(k8sClient, namespace, input.project)
      );
      return toProjectObject(codebase, ctx.portalUrl);
    } catch (error) {
      throw toPublicApiError(error, ctx, "Project read refused");
    }
  });
