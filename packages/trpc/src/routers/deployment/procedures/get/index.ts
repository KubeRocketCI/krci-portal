import { protectedProcedure } from "../../../../procedures/protected/index.js";
import {
  deploymentGetInputSchema,
  deploymentObjectSchema,
  type DeploymentObject,
} from "../../../../schemas/deployment.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { toPublicApiError } from "../../../pipelineRun/apiErrors.js";
import { defaultNamespace } from "../../../pipelineRun/defaultNamespace.js";
import { environmentsByDeployment } from "../../environments.js";
import { toDeploymentObject } from "../../object.js";
import { readDeployment, readNamespaceStages } from "../../read.js";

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
      const cdPipeline = await readDeployment(k8sClient, namespace, input.deployment);
      const environments = environmentsByDeployment(await readNamespaceStages(k8sClient, namespace));
      return toDeploymentObject(cdPipeline, environments.get(cdPipeline.metadata.name) ?? [], ctx.portalUrl);
    } catch (error) {
      throw toPublicApiError(error, ctx, "Deployment read refused");
    }
  });
