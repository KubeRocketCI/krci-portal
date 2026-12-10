const FINDINGS_STALE_TIME_MS = 5 * 60 * 1000;

interface FindingsAnswer {
  state: string;
  /** A summary answers `data` with a part for each scan type, and the part of a scan that is gone says so. */
  parts?: readonly { state: string }[];
}

/**
 * The client keeps a result with data for five minutes. A result that carries no data (DefectDojo is
 * unreachable or not configured, the scan is gone, a summary whose every scan type has no data) is stale at once:
 * with `refetchOnMount: true` the next visit asks again.
 */
function findingsStaleTime(query: { state: { data: FindingsAnswer | undefined } }): number {
  const answer = query.state.data;
  const hasData =
    answer?.state === "data" &&
    (answer.parts === undefined || answer.parts.some((part) => part.state !== "noScanData"));
  return hasData ? FINDINGS_STALE_TIME_MS : 0;
}

/**
 * The options of the findings queries (not of the pages of other branches, kept for the visit): the app client does
 * not refetch on mount unless a query asks for it.
 */
export const findingsQueryOptions = { staleTime: findingsStaleTime, refetchOnMount: true } as const;
