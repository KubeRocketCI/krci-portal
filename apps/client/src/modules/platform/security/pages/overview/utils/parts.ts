import type { UseQueryResult } from "@tanstack/react-query";

/** One part of the page: a procedure, and the blocks and the tab that show its answer. */
export interface Part {
  what: string;
  /** `null`: the part is not asked for. */
  query: Pick<UseQueryResult<{ state: string }>, "data" | "isPending" | "error" | "isFetching" | "refetch"> | null;
}

export type Failure = { kind: "unreachable" } | { kind: "failed"; message: string };

/** How the part failed: DefectDojo is unreachable, or the request failed. `null` while it loads, and once it answers. */
export function failureOf({ query }: Part): Failure | null {
  if (query === null || query.isPending) {
    return null;
  }
  if (query.data === undefined) {
    return { kind: "failed", message: query.error?.message ?? "Unknown error" };
  }
  return query.data.state === "unreachable" ? { kind: "unreachable" } : null;
}

export type PartStatus = "unasked" | "loading" | "failed" | "notConfigured" | "noScanData" | "data";

/** What the places of a part show: its data, or why they have none. */
export function partStatus(part: Part): PartStatus {
  if (part.query === null) return "unasked";
  if (part.query.isPending) return "loading";
  if (failureOf(part)) return "failed";
  const state = part.query.data?.state;
  return state === "data" || state === "notConfigured" ? state : "noScanData";
}

/** Failed parts by how they failed: parts that failed alike share one alert. */
export function groupFailures(parts: readonly Part[]): { failure: Failure; failed: Part[] }[] {
  const groups = new Map<string, { failure: Failure; failed: Part[] }>();
  for (const part of parts) {
    const failure = failureOf(part);
    if (failure) {
      const key = failure.kind === "failed" ? `failed\n${failure.message}` : failure.kind;
      const group = groups.get(key) ?? { failure, failed: [] };
      group.failed.push(part);
      groups.set(key, group);
    }
  }
  return [...groups.values()];
}
