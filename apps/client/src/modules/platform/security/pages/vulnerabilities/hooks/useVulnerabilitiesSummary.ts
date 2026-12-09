import { useQuery } from "@tanstack/react-query";
import { summaryScopeOf, type VulnerabilitiesRequest, type VulnerabilitiesSummaryRequest } from "@my-project/shared";
import { useTRPCClient } from "@/core/providers/trpc";
import { findingsQueryOptions } from "@/modules/platform/security/components/defectdojo/findingsQueryOptions";

export const vulnerabilitiesSummaryKey = (scope: VulnerabilitiesSummaryRequest) =>
  ["defectDojo", "getVulnerabilitiesSummary", scope] as const;

/**
 * The counts of the scope of the list. The key holds the scope only, so a change of severity, search, scan or page
 * asks nothing again. No `placeholderData`: the figures of another scope are not the figures of this one.
 */
export function useVulnerabilitiesSummary(input: VulnerabilitiesRequest) {
  const trpc = useTRPCClient();
  const scope = summaryScopeOf(input);

  return useQuery({
    queryKey: vulnerabilitiesSummaryKey(scope),
    queryFn: () => trpc.defectDojo.getVulnerabilitiesSummary.query(scope),
    ...findingsQueryOptions,
    enabled: input.namespace !== "",
  });
}
