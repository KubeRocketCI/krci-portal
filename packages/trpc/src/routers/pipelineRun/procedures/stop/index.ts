import { summarizePipelineRunStop, z } from "@my-project/shared";
import { PipelineRunFacade, requestFaultLog } from "../../../../facades/pipelineRun/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { stopInputSchema, stopOutputSchema } from "../../../../schemas/pipelineRunStop.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { namespaceOrDefault } from "../../defaultNamespace.js";
import { stopPipelineRuns } from "../../stopPipelineRuns.js";

/** Batch form for the Portal browser; no REST route. The REST stop is `pipelineRun.update`. */
export const pipelineRunStopProcedure = protectedProcedure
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
