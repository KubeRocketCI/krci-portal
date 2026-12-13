import { protectedProcedure } from "../../../../procedures/protected/index.js";
import {
  environmentListInputSchema,
  environmentListSchema,
  type EnvironmentList,
} from "../../../../schemas/environment.js";
import { collectionPager } from "../../../../utils/collection/index.js";
import { ENVIRONMENTS } from "../../../deployment/environments.js";
import { readDeploymentEnvironments } from "../../../deployment/read.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { toPublicApiError } from "../../../pipelineRun/apiErrors.js";
import { defaultNamespace } from "../../../pipelineRun/defaultNamespace.js";
import { toEnvironmentObject } from "../../object.js";
import { readTemplatePipelines } from "../../read.js";

export const environmentListProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/deployments/{deployment}/environments",
      protect: true,
      tags: ["environment"],
      summary: "List the Environments of a Deployment, by the order of the Environment, then by name",
      errorResponses: [400, 401, 403, 404, 500],
    },
  })
  .input(environmentListInputSchema)
  .output(environmentListSchema)
  .query(async ({ input, ctx }): Promise<EnvironmentList> => {
    try {
      const { deployment, limit, cursor } = input;
      const namespace = input.namespace ?? defaultNamespace();
      const pager = collectionPager(ENVIRONMENTS, { limit, cursor }, { namespace, deployment });

      const k8sClient = getInitializedK8sClient(ctx);
      const { environments } = await readDeploymentEnvironments(k8sClient, namespace, deployment);
      const { rows, nextCursor } = pager.pageOf(environments);
      const templatePipelines = await readTemplatePipelines(k8sClient, namespace, rows);
      return { items: rows.map((row) => toEnvironmentObject(row, templatePipelines, ctx.portalUrl)), nextCursor };
    } catch (error) {
      throw toPublicApiError(error, ctx, "Environment list refused");
    }
  });
