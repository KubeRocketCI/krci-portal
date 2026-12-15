import { compareNames } from "@my-project/shared";

/** Upper bound of the findings answer; Dependency-Track does not page its findings. */
export const SCA_FINDINGS_MAX = 1000;

/** Items of one upstream components request during the severity scan. */
export const SCA_UPSTREAM_PAGE_SIZE = 100;

/** Upstream components requests of one severity scan. */
export const SCA_UPSTREAM_MAX_PAGES = 50;

/** Most severe first. */
export const SCA_SEVERITIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO", "UNASSIGNED"] as const;
export type ScaSeverity = (typeof SCA_SEVERITIES)[number];
export type SeveritySet = ReadonlySet<ScaSeverity>;

const SCA_SEVERITIES_SET = new Set<string>(SCA_SEVERITIES);

/** Position in `SCA_SEVERITIES`: lower is more severe. A severity outside the list sorts last. */
function severityPosition(severity: string): number {
  const position = SCA_SEVERITIES.findIndex((known) => known === severity);
  return position === -1 ? SCA_SEVERITIES.length : position;
}

/** Severity descending, then component name, then vulnerability id. Returns a copy. */
export function sortFindings<
  T extends {
    vulnerability: { severity: string; vulnId: string };
    component: { name: string };
  },
>(findings: readonly T[]): T[] {
  return [...findings].sort((a, b) => {
    const severityDiff = severityPosition(a.vulnerability.severity) - severityPosition(b.vulnerability.severity);
    if (severityDiff !== 0) return severityDiff;

    return (
      compareNames(a.component.name ?? "", b.component.name ?? "") ||
      compareNames(a.vulnerability.vulnId ?? "", b.vulnerability.vulnId ?? "")
    );
  });
}

/** Keeps the first `SCA_FINDINGS_MAX` findings. `truncated`: the input was longer. */
export function truncateFindings<T>(findings: readonly T[]): {
  items: T[];
  truncated: boolean;
} {
  if (findings.length > SCA_FINDINGS_MAX) {
    return { items: findings.slice(0, SCA_FINDINGS_MAX), truncated: true };
  }
  return { items: [...findings], truncated: false };
}

/**
 * Parses a comma-separated severity list, case-insensitive, spaces trimmed.
 * `undefined`: no filter (empty input, or only commas). `"invalid"`: an unknown token.
 */
export function parseSeverityCsv(raw: string | undefined): SeveritySet | "invalid" | undefined {
  if (raw === undefined || raw === "") return undefined;
  const out = new Set<ScaSeverity>();
  for (const token of raw.split(",")) {
    const trimmed = token.trim();
    if (trimmed === "") continue;
    const upper = trimmed.toUpperCase();
    if (!SCA_SEVERITIES_SET.has(upper)) return "invalid";
    out.add(upper as ScaSeverity);
  }
  if (out.size === 0) return undefined;
  return out;
}

/** The counters of a Dependency-Track component that the severity filter reads. */
interface VulnerabilityMetrics {
  readonly critical: number;
  readonly high: number;
  readonly medium: number;
  readonly low: number;
  readonly unassigned: number;
}

const METRIC_OF_SEVERITY: Record<ScaSeverity, keyof VulnerabilityMetrics> = {
  CRITICAL: "critical",
  HIGH: "high",
  MEDIUM: "medium",
  LOW: "low",
  INFO: "unassigned",
  UNASSIGNED: "unassigned",
};

/**
 * True when the component has a vulnerability at one of the severities.
 * `INFO` and `UNASSIGNED` both read `metrics.unassigned`, the way Dependency-Track rolls them up.
 * A component without metrics matches nothing.
 */
export function componentMatchesSeverity(
  component: { readonly metrics?: VulnerabilityMetrics | null },
  allowed: SeveritySet
): boolean {
  const metrics = component.metrics;
  if (!metrics) return false;
  return [...allowed].some((severity) => metrics[METRIC_OF_SEVERITY[severity]] > 0);
}

/**
 * The page of `items`, counted from 1. A page past the end gives no items.
 * `totalCount` is the length of `items`.
 */
export function paginate<T>(
  items: readonly T[],
  pageNumber: number,
  pageSize: number
): { items: T[]; totalCount: number } {
  const start = (pageNumber - 1) * pageSize;
  if (start >= items.length) {
    return { items: [], totalCount: items.length };
  }
  return {
    items: items.slice(start, start + pageSize),
    totalCount: items.length,
  };
}

interface ComponentFetchPage<T> {
  components: readonly T[];
  totalCount: number;
}

/**
 * Reads every page from a paged upstream. Stops when the items reach the reported
 * `totalCount`, when a page is empty, or after `maxPages` requests.
 * `truncated`: `maxPages` ended the loop with items left upstream.
 * An aborted `signal` throws an `AbortError` before the next request.
 * `fetchPage` takes a page number counted from 0.
 */
export async function fetchAllComponents<T>(
  fetchPage: (pageNumber: number, pageSize: number) => Promise<ComponentFetchPage<T>>,
  opts?: { maxPages?: number; upstreamPageSize?: number; signal?: AbortSignal }
): Promise<{ items: T[]; truncated: boolean }> {
  const maxPages = opts?.maxPages ?? SCA_UPSTREAM_MAX_PAGES;
  const upstreamPageSize = opts?.upstreamPageSize ?? SCA_UPSTREAM_PAGE_SIZE;
  const signal = opts?.signal;

  const out: T[] = [];
  let truncated = false;

  for (let page = 0; page < maxPages; page += 1) {
    if (signal?.aborted) {
      throw new DOMException("fetchAllComponents aborted", "AbortError");
    }

    const res = await fetchPage(page, upstreamPageSize);
    const batch = res.components;
    if (batch.length === 0) break;
    out.push(...batch);
    if (out.length >= res.totalCount) break;
    if (page === maxPages - 1) {
      truncated = true;
    }
  }

  return { items: out, truncated };
}
