import { PipelineRunFacade, requestFaultLog } from "../../../../facades/pipelineRun/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import {
  pipelineRunLogsInputSchema,
  pipelineRunLogsSchema,
  type PipelineRunLogs,
} from "../../../../schemas/pipelineRunLogs.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { toPublicApiError } from "../../apiErrors.js";
import { defaultNamespace } from "../../defaultNamespace.js";

export const pipelineRunLogsProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/pipelineruns/{name}/logs",
      protect: true,
      tags: ["pipelinerun"],
      summary: "Read the log of a Task or a Step from the run history, with a line limit and a text filter",
      errorResponses: [400, 401, 403, 404, 500, 503],
    },
  })
  .input(pipelineRunLogsInputSchema)
  .output(pipelineRunLogsSchema)
  .query(async ({ input, ctx }): Promise<PipelineRunLogs> => {
    try {
      const { name, namespace = defaultNamespace(), ...request } = input;
      const facade = new PipelineRunFacade(getInitializedK8sClient(ctx), ctx.portalUrl, requestFaultLog(ctx));
      return await facade.logs({ namespace, name }, request);
    } catch (error) {
      throw toPublicApiError(error, ctx, "PipelineRun logs refused");
    }
  });
