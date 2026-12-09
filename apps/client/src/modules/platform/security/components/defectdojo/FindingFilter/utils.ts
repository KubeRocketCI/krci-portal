import {
  DEFECTDOJO_FINDING_STATES,
  RUNTIME_FINDING_STATES,
  findingSearchSchema,
  type DefectDojoFindingState,
  type DefectDojoLevel,
  type FindingsScope,
} from "@my-project/shared";
import type { SelectOption } from "@/core/components/form";
import { environmentLabel, placeLabel } from "../utils";
import { VULNERABILITY_FILTER_DEFAULTS } from "./constants";
import { ALL, type FilterFormValues, type FindingFilterValues, type LevelOrAll } from "./types";

export type ScopeData = Extract<FindingsScope, { state: "data" }>;

/** What a level shows. A control that is not shown keeps no value, so Clear never shows for a hidden one. */
interface LevelView {
  /** The Namespace: the workloads of a running cluster. */
  place: boolean;
  /** The Project: the codebase a CI scan ran for. */
  project: boolean;
  /** The states of the level: a running workload has no Mitigated. */
  states: readonly DefectDojoFindingState[];
  /** The scan: the Image level has two, whose tiles are blocks of their own. */
  scans: boolean;
}

const LEVEL_VIEWS: Record<DefectDojoLevel, LevelView> = {
  code: { place: false, project: true, states: DEFECTDOJO_FINDING_STATES, scans: false },
  image: { place: false, project: true, states: DEFECTDOJO_FINDING_STATES, scans: true },
  runtime: { place: true, project: false, states: RUNTIME_FINDING_STATES, scans: false },
};

/**
 * Both scopes at once, for Exposed Secrets (both of its lists) and the Findings Overview at All: no control is hidden,
 * and Mitigated stays (the Runtime part is left unasked).
 */
const BOTH_LISTS_VIEW: LevelView = { place: true, project: true, states: DEFECTDOJO_FINDING_STATES, scans: false };

/** What a level shows. No level (Exposed Secrets) and All (the Findings Overview) show both scopes. */
export function levelView(level?: LevelOrAll): LevelView {
  return level && level !== ALL ? LEVEL_VIEWS[level] : BOTH_LISTS_VIEW;
}

/**
 * A value rule: when `inert` holds (no control shows the value, or it filters nothing), the value goes back to `reset`,
 * its default, so Clear and the URL never carry it. A value that joins the bar later joins the rules with one more entry.
 */
export interface ValueRule {
  name: string;
  reset: unknown;
  inert: (view: LevelView, values: Partial<FilterFormValues>) => boolean;
}

/** A text of spaces only. It filters nothing, so it is no Search; a text that ends in a space is one (the box keeps what is typed). */
export const isBlankSearch = (text: string) => text !== "" && text.trim() === "";

export const VALUE_RULES: readonly ValueRule[] = [
  { name: "namespace", reset: VULNERABILITY_FILTER_DEFAULTS.namespace, inert: (view) => !view.place },
  // A cluster is the second half of a Namespace: with no Namespace nothing shows it.
  {
    name: "cluster",
    reset: VULNERABILITY_FILTER_DEFAULTS.cluster,
    inert: (view, { namespace }) => !view.place || !namespace,
  },
  { name: "codebase", reset: VULNERABILITY_FILTER_DEFAULTS.codebase, inert: (view) => !view.project },
  // A Level change clears it: the scan of the Image level narrows no list of another level.
  { name: "scanner", reset: VULNERABILITY_FILTER_DEFAULTS.scanner, inert: (view) => !view.scans },
  {
    name: "state",
    reset: VULNERABILITY_FILTER_DEFAULTS.state,
    inert: (view, { state }) => state !== undefined && !view.states.includes(state),
  },
  {
    name: "search",
    reset: VULNERABILITY_FILTER_DEFAULTS.search,
    inert: (_view, { search }) => search !== undefined && isBlankSearch(search),
  },
];

const isSet = (value: unknown, reset: unknown) =>
  Array.isArray(value) ? value.length > 0 : value !== undefined && value !== reset;

/**
 * The value rules, as a patch of `values`: used for the values of a URL and for a change of Level, so a link and a
 * click reach the same state.
 */
export function normalizeFindingValues(
  values: Partial<FilterFormValues>,
  rules: readonly ValueRule[] = VALUE_RULES
): Partial<Omit<FindingFilterValues, "level">> {
  const view = levelView(values.level);
  const patch: Record<string, unknown> = {};

  for (const { name, reset, inert } of rules) {
    if (isSet((values as Record<string, unknown>)[name], reset) && inert(view, values)) {
      patch[name] = reset;
    }
  }

  return patch as Partial<Omit<FindingFilterValues, "level">>;
}

/** The text a list request searches for: trimmed, and none for an empty text or one the server would refuse. */
export function searchText(text: string): string | undefined {
  const parsed = findingSearchSchema.safeParse(text);
  return parsed.success ? parsed.data : undefined;
}

export function requestSeverity({ severity }: Pick<FindingFilterValues, "severity">) {
  return severity === ALL ? undefined : severity;
}

/** The `clusters` and `workloadNamespace` of a Runtime list request, none for what is left empty. */
export function requestPlace({ cluster, namespace }: Pick<FindingFilterValues, "cluster" | "namespace">) {
  return { clusters: cluster.length > 0 ? cluster : undefined, workloadNamespace: namespace || undefined };
}

/** The value of an option that stands for a namespace the scope does not hold, as it was given. */
const APPLIED_PLACE = "applied";

/** An opaque key of a place, local to the control: the options are looked up by it, it is never read back or sent. */
const placeValue = ({ cluster, namespace }: { cluster: string; namespace: string }) =>
  JSON.stringify([cluster, namespace]);

interface PlaceSelection {
  options: SelectOption[];
  /** The value of the option that is picked, or an empty text. */
  value: string;
}

/**
 * The options of the Namespace control and the picked one. Every place of the scope is an option, those with an
 * Environment first. A namespace that is given and that no single place matches shows as it was given.
 */
export function placeSelection(
  scope: ScopeData | null,
  applied: { namespace: string; cluster: readonly string[] }
): PlaceSelection {
  const places = scope?.namespaces ?? [];
  const withCluster = (scope?.clusters.length ?? 0) > 1;

  const toOption = (place: ScopeData["namespaces"][number]): SelectOption => {
    const name = withCluster ? placeLabel(place) : place.namespace;
    const label = place.environment ? `${name} (${environmentLabel(place.environment)})` : name;
    // The label is a keyword too: the value is a key, so typing the label as it reads on the screen finds the option.
    return {
      value: placeValue(place),
      label,
      keywords: [
        label,
        place.namespace,
        place.cluster,
        ...(place.environment ? [environmentLabel(place.environment)] : []),
      ],
    };
  };
  const byLabel = (a: SelectOption, b: SelectOption) => String(a.label).localeCompare(String(b.label));

  const environments = places
    .filter((place) => place.environment)
    .map(toOption)
    .sort(byLabel);
  const others = places
    .filter((place) => !place.environment)
    .map(toOption)
    .sort(byLabel);
  const options: SelectOption[] = [
    ...environments,
    ...(environments.length > 0 && others.length > 0
      ? [{ value: "separator", label: "", kind: "separator" as const }]
      : []),
    ...others,
  ];

  if (!applied.namespace) {
    return { options, value: "" };
  }

  const matching = places.filter(
    (place) =>
      place.namespace === applied.namespace && (applied.cluster.length === 0 || applied.cluster.includes(place.cluster))
  );
  if (matching.length === 1) {
    return { options, value: placeValue(matching[0]) };
  }

  return { options: [...options, { value: APPLIED_PLACE, label: applied.namespace }], value: APPLIED_PLACE };
}

/** The `namespace` and `cluster` values of a picked option, or of none (the empty text). */
export function placeOfValue(scope: ScopeData | null, value: string): { namespace: string; cluster: string[] } {
  const place = scope?.namespaces.find((candidate) => placeValue(candidate) === value);
  return place ? { namespace: place.namespace, cluster: [place.cluster] } : { namespace: "", cluster: [] };
}
