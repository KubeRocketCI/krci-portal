import { z } from "@my-project/shared";

/**
 * Deprecated field `row` of a created run, on `pipelineRun.start` and `pipelineRun.build`.
 * Mirrors the `krci pipelinerun list` columns.
 */
export const pipelineRunStartRowSchema = z.object({
  name: z.string(),
  status: z.string(),
  project: z.string(),
  pr: z.string(),
  author: z.string(),
  type: z.string(),
  started: z.string(),
  duration: z.string(),
});

export type PipelineRunStartRow = z.infer<typeof pipelineRunStartRowSchema>;
