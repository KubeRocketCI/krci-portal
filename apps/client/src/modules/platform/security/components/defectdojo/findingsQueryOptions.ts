import type { SecurityLineLevels } from "@my-project/shared";
import { levelVerdicts } from "./SecurityStatus/levelVerdicts";

const FINDINGS_STALE_TIME_MS = 5 * 60 * 1000;

interface FindingsAnswer {
  state: string;
  /** A summary answers `data` with a part for each scan type, and the part of a scan that is gone says so. */
  parts?: readonly { state: string }[];
  /** A project answers `data` with its levels, those without a scan too. */
  levels?: SecurityLineLevels;
}

/** A summary whose every scan type has no data, or a project with a level that its page shows as "No scan data". */
function lacksScans({ parts, levels }: FindingsAnswer): boolean {
  if (levels) return Object.values(levelVerdicts({ levels })).some(({ value }) => value.state === "noScanData");
  return parts !== undefined && parts.every(({ state }) => state === "noScanData");
}

/**
 * The client keeps a result with data for five minutes. A result that carries no data (DefectDojo is
 * unreachable or not configured, the scan is gone) or lacks scans, which may be uploaded within minutes, is stale at
 * once: with `refetchOnMount: true` the next visit asks again.
 */
function findingsStaleTime(query: { state: { data: FindingsAnswer | undefined } }): number {
  const answer = query.state.data;
  return answer?.state === "data" && !lacksScans(answer) ? FINDINGS_STALE_TIME_MS : 0;
}

/**
 * The options of the findings queries (not of the pages of other branches, kept for the visit): the app client does
 * not refetch on mount unless a query asks for it.
 */
export const findingsQueryOptions = { staleTime: findingsStaleTime, refetchOnMount: true } as const;
