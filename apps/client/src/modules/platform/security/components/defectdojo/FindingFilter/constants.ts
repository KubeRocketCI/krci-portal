import type { DefectDojoLevel } from "@my-project/shared";
import {
  ALL,
  type FindingFilterControl,
  type FindingFilterValues,
  type LevelOrAll,
  type OverviewFilterValues,
  type SecretFilterValues,
} from "./types";

export const VULNERABILITY_FILTER_DEFAULTS: FindingFilterValues = {
  search: "",
  level: "runtime",
  namespace: "",
  cluster: [],
  codebase: "",
  severity: ALL,
  state: "active",
  scanner: "",
};

/** Exposed Secrets shows its Code and its Runtime list together, so it has no Level and no Search. */
export const SECRET_FILTER_DEFAULTS: SecretFilterValues = {
  namespace: "",
  cluster: [],
  codebase: "",
  severity: ALL,
  state: "active",
};

export const OVERVIEW_FILTER_DEFAULTS: OverviewFilterValues = {
  level: ALL,
  namespace: "",
  cluster: [],
  codebase: "",
  severity: ALL,
  state: "active",
};

/** Every control of a bar, with its columns at the widest layout. The page picks the ones it shows, in this order. */
export const FINDING_FILTER_CONTROLS = {
  search: { name: "search", spans: 3, tooltip: "Matches the CVE id and the component name." },
  level: { name: "level", spans: 2 },
  namespace: { name: "namespace", spans: 2 },
  codebase: { name: "codebase", spans: 2 },
  severity: { name: "severity", spans: 2 },
  state: { name: "state", spans: 2 },
} as const satisfies Record<string, FindingFilterControl>;

const { search, level, namespace, codebase, severity, state } = FINDING_FILTER_CONTROLS;

/** At Code the title of a finding is a rule id, where at Runtime and Image it holds the vulnerability id and the component. */
const codeSearch = { ...search, tooltip: "Matches the rule id." };

/**
 * The controls of Vulnerabilities by Level: a Runtime finding is in a namespace of a cluster, the others are of a
 * project. No Severity: the tiles over the list are its control.
 */
export const VULNERABILITY_CONTROLS: Record<DefectDojoLevel, readonly FindingFilterControl[]> = {
  runtime: [search, level, namespace, state],
  image: [search, level, codebase, state],
  code: [codeSearch, level, codebase, state],
};

/**
 * Exposed Secrets shows both of its lists, so both scopes are controls; each narrows one of them. No Severity: the tiles
 * of its two sections are its control, and a press sets it for both.
 */
export const SECRET_CONTROLS: readonly FindingFilterControl[] = [
  { ...namespace, tooltip: "Narrows the Runtime list." },
  { ...codebase, tooltip: "Narrows the Code list." },
  state,
];

const overviewControls = (scopes: readonly FindingFilterControl[]): readonly FindingFilterControl[] => [
  { ...level, allOption: true },
  ...scopes,
  { ...severity, tooltip: "Narrows the Namespaces and Projects tabs." },
  state,
];

const projectControls = overviewControls([codebase]);

/**
 * The controls of the Findings Overview by the Level in view: the Namespace while Runtime is in view, the Project while
 * Code or Image is.
 */
export const OVERVIEW_CONTROLS: Record<LevelOrAll, readonly FindingFilterControl[]> = {
  [ALL]: overviewControls([namespace, codebase]),
  code: projectControls,
  image: projectControls,
  runtime: overviewControls([namespace]),
};

/** The bar is a container: a control takes columns by the width of the bar, not of the window. */
export const SPAN_CLASSES = {
  1: "col-span-6 @min-[40rem]:col-span-4 @min-[70rem]:col-span-1",
  2: "col-span-6 @min-[40rem]:col-span-4 @min-[70rem]:col-span-2",
  3: "col-span-6 @min-[40rem]:col-span-4 @min-[70rem]:col-span-3",
} as const satisfies Record<FindingFilterControl["spans"], string>;
