import { useQuery } from "@tanstack/react-query";
import type { FindingsScopeInput } from "@my-project/shared";
import { useTRPCClient } from "@/core/providers/trpc";
import { findingsQueryOptions } from "./findingsQueryOptions";

export const findingsScopeKey = (input: FindingsScopeInput) => ["defectDojo", "getFindingsScope", input] as const;

export function useFindingsScope(input: FindingsScopeInput, { enabled = true }: { enabled?: boolean } = {}) {
  const trpc = useTRPCClient();

  return useQuery({
    queryKey: findingsScopeKey(input),
    queryFn: () => trpc.defectDojo.getFindingsScope.query(input),
    ...findingsQueryOptions,
    enabled: enabled && input.namespace !== "",
  });
}
