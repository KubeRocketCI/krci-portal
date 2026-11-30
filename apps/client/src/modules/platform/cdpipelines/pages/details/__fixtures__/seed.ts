import type { QueryClient } from "@tanstack/react-query";
import {
  pipelineEnvironmentsSchema,
  type PipelineEnvironments,
  type PipelineEnvironmentsInput,
} from "@my-project/shared";
import { withAppProviders } from "@sb/index";
import { pipelineEnvironmentsKey } from "../hooks/usePipelineEnvironments";
import testbed from "./testbed.json";

export interface Answer {
  input: PipelineEnvironmentsInput;
  environments: PipelineEnvironments;
}

const answerOf = ({ input, output }: { input: PipelineEnvironmentsInput; output: unknown }): Answer => ({
  input,
  environments: pipelineEnvironmentsSchema.parse(output),
});

/**
 * The answer of `getPipelineEnvironments` for CDPipeline demo, recorded on the testbed by
 * packages/trpc/scripts/record-cdpipeline-fixtures.ts, checked against the schema of the procedure.
 */
export const RECORDED = answerOf(testbed.pipeline);

/** The answers recorded with DefectDojo not configured, and with DefectDojo refusing the connection. */
export const recordedOutage = (outage: "notConfigured" | "unreachable") => answerOf(testbed[outage]);

export function environmentsOf({ environments }: Answer) {
  if (environments.state !== "data") {
    throw new Error("The recording of demo has no data");
  }
  return environments.environments;
}

/**
 * An answer that is not "data" is stale at once and asked again on mount; in Storybook that request fails and the
 * seeded answer stays.
 */
export const seedPipelineEnvironments =
  ({ input, environments }: Answer) =>
  (queryClient: QueryClient) => {
    queryClient.setQueryData(pipelineEnvironmentsKey(input), environments);
  };

export const seeded = (answer: Answer) => [withAppProviders({ seedQueryCache: seedPipelineEnvironments(answer) })];
