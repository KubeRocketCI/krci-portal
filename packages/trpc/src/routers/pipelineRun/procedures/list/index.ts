import { PipelineRunFacade, requestFaultLog } from "../../../../facades/pipelineRun/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import {
  pipelineRunListInputSchema,
  pipelineRunListSchema,
  type PipelineRunList,
} from "../../../../schemas/pipelineRunList.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { toPublicApiError } from "../../apiErrors.js";
import { defaultNamespace } from "../../defaultNamespace.js";

export const pipelineRunListProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/pipelineruns",
      protect: true,
      tags: ["pipelinerun"],
      summary: "Find PipelineRuns, live and archived, newest first",
      errorResponses: [400, 401, 403, 404, 409, 500],
    },
  })
  .input(pipelineRunListInputSchema)
  .output(pipelineRunListSchema)
  .query(async ({ input, ctx }): Promise<PipelineRunList> => {
    try {
      const facade = new PipelineRunFacade(getInitializedK8sClient(ctx), ctx.portalUrl, requestFaultLog(ctx));
      return await facade.list({ ...input, namespace: input.namespace ?? defaultNamespace() });
    } catch (error) {
      throw toPublicApiError(error, ctx, "PipelineRun list refused");
    }
  });
