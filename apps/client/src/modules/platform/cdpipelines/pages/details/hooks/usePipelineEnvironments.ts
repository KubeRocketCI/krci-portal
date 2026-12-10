import { useQuery } from "@tanstack/react-query";
import type { PipelineEnvironmentsInput } from "@my-project/shared";
import { useTRPCClient } from "@/core/providers/trpc";
import { findingsQueryOptions } from "@/modules/platform/security/components/defectdojo/findingsQueryOptions";

export const pipelineEnvironmentsKey = (input: PipelineEnvironmentsInput) =>
  ["defectDojo", "getPipelineEnvironments", input] as const;

/**
 * The runtime security of every Environment of a CDPipeline in one answer: the row of the Environments tab asks once
 * for all its cards.
 */
export function usePipelineEnvironments(input: PipelineEnvironmentsInput) {
  const trpc = useTRPCClient();

  return useQuery({
    queryKey: pipelineEnvironmentsKey(input),
    queryFn: () => trpc.defectDojo.getPipelineEnvironments.query(input),
    ...findingsQueryOptions,
  });
}
