import { pipelineEnvironmentsInputSchema, pipelineEnvironmentsSchema } from "@my-project/shared";
import { createDefectDojoClient, isDefectDojoConfigured } from "../../../../clients/defectDojo/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { composePipelineEnvironments } from "../../pipelineEnvironments/compose.js";
import { loadPipelineStages } from "../../pipelineEnvironments/facts.js";

/**
 * The counts of each Environment of a CDPipeline, for the Environments tab of its page. The Stages come from the
 * Kubernetes objects the signed-in user can read, not from the browser.
 */
export const getPipelineEnvironmentsProcedure = protectedProcedure
  .input(pipelineEnvironmentsInputSchema)
  .output(pipelineEnvironmentsSchema)
  .query(async ({ input, ctx }) => {
    if (!isDefectDojoConfigured(process.env)) {
      return { state: "notConfigured" };
    }

    const stages = await loadPipelineStages(ctx.session, input);
    return composePipelineEnvironments(createDefectDojoClient(), stages);
  });
