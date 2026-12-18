import { protectedProcedure } from "../../../../procedures/protected/index.js";
import {
  environmentGetInputSchema,
  environmentProjectListSchema,
  type EnvironmentProjectList,
} from "../../../../schemas/environment.js";
import { readDeploymentEnvironments } from "../../../deployment/read.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { toPublicApiError } from "../../../pipelineRun/apiErrors.js";
import { defaultNamespace } from "../../../pipelineRun/defaultNamespace.js";
import { readEnvironmentProjects } from "../../projects.js";
import { findEnvironment } from "../../read.js";

export const environmentProjectsProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/deployments/{deployment}/environments/{environment}/projects",
      protect: true,
      tags: ["environment"],
      summary:
        "Read the deployed state of an Environment: one row for each Project of the Deployment, by name, " +
        "with the Deployed version, the health and the sync of its Argo CD application, " +
        "the Version source, the Latest version and the Stable version",
      errorResponses: [400, 401, 403, 404, 500],
    },
  })
  .input(environmentGetInputSchema)
  .output(environmentProjectListSchema)
  .query(async ({ input, ctx }): Promise<EnvironmentProjectList> => {
    try {
      const namespace = input.namespace ?? defaultNamespace();
      const k8sClient = getInitializedK8sClient(ctx);
      const { cdPipeline, environments } = await readDeploymentEnvironments(k8sClient, namespace, input.deployment);
      const environment = findEnvironment(environments, input.deployment, input.environment);
      return {
        items: await readEnvironmentProjects(k8sClient, ctx, namespace, { cdPipeline, environment, environments }),
      };
    } catch (error) {
      throw toPublicApiError(error, ctx, "Environment projects read refused");
    }
  });
