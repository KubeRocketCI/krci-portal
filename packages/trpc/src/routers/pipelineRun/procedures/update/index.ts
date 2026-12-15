import { z } from "@my-project/shared";
import { PipelineRunFacade, requestFaultLog } from "../../../../facades/pipelineRun/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { pipelineRunStopOutcomeSchema, updateInputSchema } from "../../../../schemas/pipelineRunStop.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { namespaceOrDefault } from "../../defaultNamespace.js";
import { stopPipelineRuns } from "../../stopPipelineRuns.js";

export const pipelineRunUpdateProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "PATCH",
      path: "/v1/pipelineruns/{name}",
      protect: true,
      tags: ["pipelinerun"],
      summary: "Stop one PipelineRun that is in progress",
      // A failure of the run is the `failed` result with HTTP 200.
      errorResponses: [400, 401, 500],
    },
  })
  .input(updateInputSchema)
  .output(pipelineRunStopOutcomeSchema)
  .mutation(async ({ input, ctx }): Promise<z.infer<typeof pipelineRunStopOutcomeSchema>> => {
    const run = { name: input.name, namespace: namespaceOrDefault(input.namespace, ctx) };
    const k8sClient = getInitializedK8sClient(ctx);
    const facade = new PipelineRunFacade(k8sClient, ctx.portalUrl, requestFaultLog(ctx));
    const [outcome] = await stopPipelineRuns(k8sClient, [run], (ref) => facade.isInRunHistory(ref));

    return outcome;
  });
