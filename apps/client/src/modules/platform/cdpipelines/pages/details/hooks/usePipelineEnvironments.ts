import { useQuery } from "@tanstack/react-query";
import type { PipelineEnvironmentsInput } from "@my-project/shared";
import { useTRPCClient } from "@/core/providers/trpc";
import { findingsQueryOptions } from "@/modules/platform/security/components/defectdojo/findingsQueryOptions";

export const pipelineEnvironmentsKey = (input: PipelineEnvironmentsInput) =>
  ["defectDojo", "getPipelineEnvironments", input] as const;

/** The counts of each Environment of a CDPipeline. Every card of the Environments tab reads the one answer. */
export function usePipelineEnvironments(input: PipelineEnvironmentsInput) {
  const trpc = useTRPCClient();

  return useQuery({
    queryKey: pipelineEnvironmentsKey(input),
    queryFn: () => trpc.defectDojo.getPipelineEnvironments.query(input),
    ...findingsQueryOptions,
  });
}
