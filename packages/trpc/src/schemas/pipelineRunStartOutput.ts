import { z } from "@my-project/shared";
import { pipelineRunObjectSchema } from "./pipelineRunObject.js";
import { pipelineRunStartRowSchema } from "./pipelineRunStartRow.js";

/** Rendered PipelineRun resource as a JSON object. Never a serialised string. */
export const manifestSchema = z.record(z.string(), z.unknown());

/**
 * Output of `pipelineRun.start` and `pipelineRun.build`, discriminated by `kind`:
 *   - `created`: `pipelineRun` is the created run.
 *   - `dryRun`: nothing was created; `manifest` is the rendered resource.
 *
 * Public OpenAPI contract: no field is removed. No `.strict()`: a client ignores a field that it does not know.
 */
export const startOutputSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("created"),
    row: pipelineRunStartRowSchema.openapi({
      deprecated: true,
      description: "Deprecated: `pipelineRun` holds the new run.",
    }),
    pipelineRun: pipelineRunObjectSchema,
  }),
  z.object({ kind: z.literal("dryRun"), manifest: manifestSchema }),
]);

export type StartOutput = z.infer<typeof startOutputSchema>;
