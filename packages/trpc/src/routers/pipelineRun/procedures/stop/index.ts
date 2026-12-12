import { summarizePipelineRunStop } from "@my-project/shared";
import { z } from "zod";
import { PipelineRunFacade, requestFaultLog } from "../../../../facades/pipelineRun/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { stopInputSchema, stopOutputSchema } from "../../../../schemas/pipelineRunStop.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { namespaceOrDefault } from "../../defaultNamespace.js";
import { stopPipelineRuns } from "../../stopPipelineRuns.js";

export const pipelineRunStopProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "POST",
      path: "/v1/pipelineruns/stop",
      protect: true,
      tags: ["pipelinerun"],
      summary: "Stop PipelineRuns that are in progress",
      // Per-run failures are reported in `results` with HTTP 200.
      errorResponses: [400, 401, 500],
    },
  })
  .input(stopInputSchema)
  .output(stopOutputSchema)
  .mutation(async ({ input, ctx }): Promise<z.infer<typeof stopOutputSchema>> => {
    // Before `stopPipelineRuns`: it removes duplicate runs by namespace and name.
    const runs = input.runs.map(({ name, namespace }) => ({ name, namespace: namespaceOrDefault(namespace, ctx) }));
    const k8sClient = getInitializedK8sClient(ctx);
    const facade = new PipelineRunFacade(k8sClient, ctx.portalUrl, requestFaultLog(ctx));
    const results = await stopPipelineRuns(k8sClient, runs, (run) => facade.isInRunHistory(run));

    return { results, summary: summarizePipelineRunStop(results) };
  });
