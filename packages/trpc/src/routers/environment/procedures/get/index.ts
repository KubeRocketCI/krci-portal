import { protectedProcedure } from "../../../../procedures/protected/index.js";
import {
  environmentGetInputSchema,
  environmentObjectSchema,
  type EnvironmentObject,
} from "../../../../schemas/environment.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { toPublicApiError } from "../../../pipelineRun/apiErrors.js";
import { defaultNamespace } from "../../../pipelineRun/defaultNamespace.js";
import { toEnvironmentObject } from "../../object.js";
import { readDeploymentEnvironments } from "../../../deployment/read.js";
import { findEnvironment, readTemplatePipelines } from "../../read.js";

export const environmentGetProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/deployments/{deployment}/environments/{environment}",
      protect: true,
      tags: ["environment"],
      summary: "Read one Environment of a Deployment by its name",
      errorResponses: [400, 401, 403, 404, 500],
    },
  })
  .input(environmentGetInputSchema)
  .output(environmentObjectSchema)
  .query(async ({ input, ctx }): Promise<EnvironmentObject> => {
    try {
      const { deployment, environment } = input;
      const namespace = input.namespace ?? defaultNamespace();
      const k8sClient = getInitializedK8sClient(ctx);
      const { environments } = await readDeploymentEnvironments(k8sClient, namespace, deployment);
      const stage = findEnvironment(environments, deployment, environment);
      const templatePipelines = await readTemplatePipelines(k8sClient, namespace, [stage]);
      return toEnvironmentObject(stage, templatePipelines, ctx.portalUrl);
    } catch (error) {
      throw toPublicApiError(error, ctx, "Environment read refused");
    }
  });
