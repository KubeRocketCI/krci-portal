import { z } from "@my-project/shared";
import { pipelineRunObjectSchema } from "./pipelineRunObject.js";

/** Rendered PipelineRun resource as a JSON object. Never a serialised string. */
export const manifestSchema = z.record(z.string(), z.unknown());

const dryRunSchema = z.object({ kind: z.literal("dryRun"), manifest: manifestSchema });

/**
 * Output of `pipelineRun.start`, `pipelineRun.build` and `pipelineRun.deploy`, discriminated by `kind`:
 *   - `created`: `pipelineRun` is the created run.
 *   - `dryRun`: nothing was created; `manifest` is the rendered resource.
 *
 * Public OpenAPI contract. No `.strict()`: a client ignores a field that it does not know.
 */
export const startRunOutputSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("created"), pipelineRun: pipelineRunObjectSchema }),
  dryRunSchema,
]);

export type StartRunOutput = z.infer<typeof startRunOutputSchema>;
