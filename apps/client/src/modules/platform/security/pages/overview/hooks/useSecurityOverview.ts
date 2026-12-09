import { useQuery } from "@tanstack/react-query";
import {
  type DefectDojoFindingState,
  type SecurityOverviewCodebasesRequest,
  type SecurityOverviewRequest,
} from "@my-project/shared";
import { useTRPCClient } from "@/core/providers/trpc";
import { findingsQueryOptions } from "@/modules/platform/security/components/defectdojo/findingsQueryOptions";

export const securityOverviewKey = (input: SecurityOverviewRequest) =>
  ["defectDojo", "getSecurityOverview", input] as const;

export const securityOverviewCodebasesKey = (input: SecurityOverviewCodebasesRequest) =>
  ["defectDojo", "getSecurityOverviewCodebases", input] as const;

export interface SecurityOverviewOptions {
  /** The installation namespace. */
  namespace: string;
  state: DefectDojoFindingState;
}

/**
 * Both parts of the overview, asked for at once: the Code and Image blocks come from the Codebases part. Under a state
 * other than Active the Runtime part is not asked for, and `runtime` is `null`: DefectDojo would count the findings of
 * closed runtime tests.
 */
export function useSecurityOverview({ namespace, state }: SecurityOverviewOptions) {
  const trpc = useTRPCClient();
  const askedForRuntime = state === "active";
  const runtimeInput: SecurityOverviewRequest = { namespace, state: "active" };

  const runtime = useQuery({
    queryKey: securityOverviewKey(runtimeInput),
    queryFn: () => trpc.defectDojo.getSecurityOverview.query(runtimeInput),
    ...findingsQueryOptions,
    enabled: namespace !== "" && askedForRuntime,
  });

  const codebases = useQuery({
    queryKey: securityOverviewCodebasesKey({ namespace, state }),
    queryFn: () => trpc.defectDojo.getSecurityOverviewCodebases.query({ namespace, state }),
    ...findingsQueryOptions,
    enabled: namespace !== "",
  });

  return { runtime: askedForRuntime ? runtime : null, codebases };
}
