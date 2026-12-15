import {
  PIPELINE_RUN_STOP_MAX_RUNS,
  pipelineRunStopResultEnum,
  pipelineRunStopSkipReasonEnum,
  z,
} from "@my-project/shared";
import { optionalNamespaceSchema } from "./pipelineRunNamespace.js";
import { tektonInputSchemas } from "./tektonInput.js";

const pipelineRunRefSchema = z.object({
  namespace: tektonInputSchemas.namespace,
  name: tektonInputSchemas.k8sSubdomainName,
});

const pipelineRunStopRefSchema = pipelineRunRefSchema.extend({ namespace: optionalNamespaceSchema }).strict();

export const stopInputSchema = z
  .object({
    runs: z.array(pipelineRunStopRefSchema).min(1).max(PIPELINE_RUN_STOP_MAX_RUNS),
  })
  .strict();

/** Body of `PATCH /v1/pipelineruns/{name}`; `state` takes only `stopped`. */
export const updateInputSchema = z
  .object({
    name: tektonInputSchemas.k8sSubdomainName,
    namespace: optionalNamespaceSchema,
    state: z.literal("stopped"),
  })
  .strict();

const pipelineRunStopReasonEnum = z.enum([...pipelineRunStopSkipReasonEnum.options, "not_found", "forbidden", "error"]);
export const pipelineRunStopReason = pipelineRunStopReasonEnum.enum;

/**
 * Outcome for one requested run. `reason` is set for `skipped` and `failed`.
 * `namespace` is the namespace that the stop used.
 *
 * Public OpenAPI contract: flat object, no discriminated union; enum values must not change.
 * No `.strict()`: a client ignores a field that it does not know.
 */
export const pipelineRunStopOutcomeSchema = pipelineRunRefSchema.extend({
  result: pipelineRunStopResultEnum,
  reason: pipelineRunStopReasonEnum.optional(),
});

export type PipelineRunStopOutcome = z.infer<typeof pipelineRunStopOutcomeSchema>;

/** `results` follows input order with duplicate runs removed. */
export const stopOutputSchema = z.object({
  results: z.array(pipelineRunStopOutcomeSchema),
  summary: z.object({
    stopping: z.number().int(),
    skipped: z.number().int(),
    failed: z.number().int(),
  }),
});
