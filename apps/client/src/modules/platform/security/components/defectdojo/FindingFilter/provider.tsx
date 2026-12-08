import type { ReactNode } from "react";
import { FilterProvider } from "@/core/providers/Filter";
import { SECRET_FILTER_DEFAULTS, VULNERABILITY_FILTER_DEFAULTS } from "./constants";
import type { FindingFilterKind, FindingFilterValues } from "./types";
import { normalizeFindingValues } from "./utils";

// The server filters and pages the findings, so the table has nothing to match.
const MATCH_FUNCTIONS = {};

// `resetKeys`: the search params that a filter write removes: the page keys of a list, which a filter change returns to
// its first page, and the keys of the links saved before the Search, which no control reads.
const CONFIGS = {
  vulnerabilities: {
    defaultValues: VULNERABILITY_FILTER_DEFAULTS,
    resetKeys: ["page", "vulnerabilityId", "component"],
  },
  secrets: {
    // The form of Exposed Secrets has no `search` and no `level`: without a `level`, `levelView` shows both lists.
    defaultValues: SECRET_FILTER_DEFAULTS as FindingFilterValues,
    resetKeys: ["codePage", "runtimePage"],
  },
} as const;

export interface FindingFilterProviderProps {
  kind: FindingFilterKind;
  children: ReactNode;
}

/** The filter of a Security > Findings list, in the URL. A change of a filter returns the list to its first page. */
export function FindingFilterProvider({ kind, children }: FindingFilterProviderProps) {
  return (
    <FilterProvider<unknown, FindingFilterValues>
      matchFunctions={MATCH_FUNCTIONS}
      normalizeUrlValues={normalizeFindingValues}
      syncWithUrl
      {...CONFIGS[kind]}
    >
      {children}
    </FilterProvider>
  );
}
