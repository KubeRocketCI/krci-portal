import type {
  DefectDojoFindingState,
  DefectDojoImageScanner,
  DefectDojoLevel,
  DefectDojoSeverity,
} from "@my-project/shared";

/** The sentinel of "every value" in the Severity select. */
export const ALL = "all";

/** The values of the filter form of the Security > Findings lists. Exposed Secrets has no `search` and no `level`. */
export type FindingFilterValues = {
  search: string;
  level: DefectDojoLevel;
  /** The namespace of the workloads; with `cluster`, the place the Namespace control picks. */
  namespace: string;
  cluster: string[];
  /** The Project. */
  codebase: string;
  severity: DefectDojoSeverity | typeof ALL;
  state: DefectDojoFindingState;
  /** The scan a press on a tile of the Image level narrows the list to. No control of the bar sets it; empty: both scans. */
  scanner: DefectDojoImageScanner | "";
};

export type SecretFilterValues = Omit<FindingFilterValues, "search" | "level" | "scanner">;

/** A value with a control of its own. `cluster` has none: it is the second half of the Namespace value. */
type FindingFilterControlName = Exclude<keyof FindingFilterValues, "cluster" | "scanner">;

export interface FindingFilterControl {
  name: FindingFilterControlName;
  /** Columns of the bar's grid at the widest layout; `SPAN_CLASSES` has the narrower ones. */
  spans: 1 | 2 | 3;
  tooltip?: string;
}

export type FindingFilterKind = "vulnerabilities" | "secrets";
