import { protectedProcedure } from "../../../../procedures/protected/index.js";
import {
  deploymentGetInputSchema,
  deploymentObjectSchema,
  type DeploymentObject,
} from "../../../../schemas/deployment.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { toPublicApiError } from "../../../pipelineRun/apiErrors.js";
import { defaultNamespace } from "../../../pipelineRun/defaultNamespace.js";
import { toDeploymentObject } from "../../object.js";
import { readDeploymentEnvironments } from "../../read.js";

export const deploymentGetProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/deployments/{deployment}",
      protect: true,
      tags: ["deployment"],
      summary: "Read one Deployment by its name",
      errorResponses: [400, 401, 403, 404, 500],
    },
  })
  .input(deploymentGetInputSchema)
  .output(deploymentObjectSchema)
  .query(async ({ input, ctx }): Promise<DeploymentObject> => {
    try {
      const namespace = input.namespace ?? defaultNamespace();
      const k8sClient = getInitializedK8sClient(ctx);
      const { cdPipeline, environments } = await readDeploymentEnvironments(k8sClient, namespace, input.deployment);
      return toDeploymentObject(cdPipeline, environments, ctx.portalUrl);
    } catch (error) {
      throw toPublicApiError(error, ctx, "Deployment read refused");
    }
  });
