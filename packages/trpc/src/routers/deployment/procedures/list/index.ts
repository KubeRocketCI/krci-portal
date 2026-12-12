import { k8sCDPipelineConfig, type CDPipeline } from "@my-project/shared";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import {
  deploymentListInputSchema,
  deploymentListSchema,
  type DeploymentList,
} from "../../../../schemas/deployment.js";
import { collectionPager, type CollectionOrder } from "../../../../utils/collection/index.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { toPublicApiError, withAccess } from "../../../pipelineRun/apiErrors.js";
import { defaultNamespace } from "../../../pipelineRun/defaultNamespace.js";
import { listCompleteOrThrow } from "../../../pipelineRun/lookup.js";
import { environmentsByDeployment } from "../../environments.js";
import { toDeploymentObject } from "../../object.js";
import { readNamespaceStages } from "../../read.js";

const DEPLOYMENTS: CollectionOrder<CDPipeline> = { collection: "deployments" };

export const deploymentListProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/deployments",
      protect: true,
      tags: ["deployment"],
      summary: "List the Deployments of a namespace, sorted by name",
      errorResponses: [400, 401, 403, 500],
    },
  })
  .input(deploymentListInputSchema)
  .output(deploymentListSchema)
  .query(async ({ input, ctx }): Promise<DeploymentList> => {
    try {
      const { limit, cursor } = input;
      const namespace = input.namespace ?? defaultNamespace();
      const pager = collectionPager(DEPLOYMENTS, { limit, cursor }, { namespace });

      const k8sClient = getInitializedK8sClient(ctx);
      const cdPipelines = await withAccess("Deployments", "list", namespace, () =>
        listCompleteOrThrow<CDPipeline>(k8sClient, k8sCDPipelineConfig, namespace, "")
      );
      // Also for an empty page: a Caller with no Stage access gets 403 on each page.
      const environments = environmentsByDeployment(await readNamespaceStages(k8sClient, namespace));
      const { rows, nextCursor } = pager.pageOf(cdPipelines);
      return {
        items: rows.map((row) => toDeploymentObject(row, environments.get(row.metadata.name) ?? [], ctx.portalUrl)),
        nextCursor,
      };
    } catch (error) {
      throw toPublicApiError(error, ctx, "Deployment list refused");
    }
  });
