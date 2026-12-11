import { useTRPCClient } from "@/core/providers/trpc";
import { useQuery } from "@tanstack/react-query";
import { portfolioMetricsQueryKey } from "@/modules/platform/security/pages/sca/hooks/usePortfolioMetrics";

export function useLatestPortfolioMetrics() {
  const trpc = useTRPCClient();

  return useQuery({
    queryKey: portfolioMetricsQueryKey(1),
    queryFn: () => trpc.dependencyTrack.getPortfolioMetrics.query({ days: 1 }),
    staleTime: 5 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
    retry: false,
  });
}
