import { z } from "zod";
import { pipelineRunObjectSchema } from "./pipelineRunObject.js";
import { pipelineRunStartRowSchema } from "./pipelineRunStartRow.js";

/** Rendered PipelineRun resource as a JSON object. Never a serialised string. */
export const manifestSchema = z.record(z.string(), z.unknown());

const dryRunSchema = z.object({ kind: z.literal("dryRun"), manifest: manifestSchema });

/**
 * Output of `pipelineRun.start`, discriminated by `kind`:
 *   - `created`: `row` is the projected list entry of the created run.
 *   - `dryRun`: nothing was created; `manifest` is the rendered resource.
 *
 * Public OpenAPI contract: no field is removed. No `.strict()`: a client ignores a field that it does not know.
 */
export const startOutputSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("created"), row: pipelineRunStartRowSchema }),
  dryRunSchema,
]);

export const buildOutputSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("created"),
    row: pipelineRunStartRowSchema.openapi({
      deprecated: true,
      description: "Deprecated: `pipelineRun` holds the new run.",
    }),
    pipelineRun: pipelineRunObjectSchema,
  }),
  dryRunSchema,
]);

export type BuildOutput = z.infer<typeof buildOutputSchema>;
