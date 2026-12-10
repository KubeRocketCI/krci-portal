import { skipToken, useQuery } from "@tanstack/react-query";
import type { ExposedSecretsSummaryRequest } from "@my-project/shared";
import { useTRPCClient } from "@/core/providers/trpc";
import { findingsQueryOptions } from "@/modules/platform/security/components/defectdojo/findingsQueryOptions";

export const exposedSecretsSummaryKey = (scope: ExposedSecretsSummaryRequest | null) =>
  ["defectDojo", "getExposedSecretsSummary", scope] as const;

/**
 * The counts of the scope of a list, or with `newestOnly` its date alone. The key holds the scope only, so a change of
 * severity or page asks nothing again. `null`: not asked for, and the query has no data: a caller relies on that, so
 * the query takes no placeholder data.
 */
export function useExposedSecretsSummary(scope: ExposedSecretsSummaryRequest | null) {
  const trpc = useTRPCClient();

  return useQuery({
    queryKey: exposedSecretsSummaryKey(scope),
    queryFn: scope?.namespace ? () => trpc.defectDojo.getExposedSecretsSummary.query(scope) : skipToken,
    ...findingsQueryOptions,
  });
}
