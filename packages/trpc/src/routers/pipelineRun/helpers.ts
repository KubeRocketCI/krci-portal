import { pipelineLabels, type Pipeline, type PipelineRunDraft } from "@my-project/shared";

/** Tekton PipelineRun param entry as supplied by the platform's CRD. */
export interface PipelineParam {
  name: string;
  value?: unknown;
}

/**
 * Merge user-supplied param overrides over Pipeline defaults.
 *
 * - Defaults appear first (one per name); user-supplied overrides replace
 *   their value in place.
 * - Names absent from defaults are added.
 * - Final output is sorted alphabetically by name so dry-run manifests are
 *   deterministic for diffs and snapshot tests.
 */
export function mergeParams(
  defaults: readonly PipelineParam[] | undefined,
  userParams: Readonly<Record<string, string>> | undefined
): PipelineParam[] {
  const overrides = userParams ?? {};
  const out: PipelineParam[] = [];
  const seen = new Set<string>();

  for (const def of defaults ?? []) {
    if (Object.hasOwn(overrides, def.name)) {
      out.push({ name: def.name, value: overrides[def.name] });
    } else {
      out.push({ name: def.name, value: def.value });
    }

    seen.add(def.name);
  }

  for (const [name, value] of Object.entries(overrides)) {
    if (!seen.has(name)) {
      out.push({ name, value });
    }
  }

  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Merge user-supplied labels over the draft's existing labels. User wins on
 * key collisions, which lets callers override TriggerTemplate-seeded label
 * values.
 */
export function mergeLabels(
  draftLabels: Readonly<Record<string, string | undefined>> | undefined,
  userLabels: Readonly<Record<string, string>> | undefined
): Record<string, string> {
  const out: Record<string, string> = {};

  for (const [k, v] of Object.entries(draftLabels ?? {})) {
    if (typeof v === "string") {
      out[k] = v;
    }
  }

  for (const [k, v] of Object.entries(userLabels ?? {})) {
    out[k] = v;
  }

  return out;
}

/** Kubernetes object names are capped at 63 chars; the apiserver appends 5 to `generateName`. */
const MAX_GENERATE_NAME_LENGTH = 63 - 5;

/** Cut `prefix` to the name budget, keeping its trailing dash when it has one. */
function fitGenerateName(prefix: string): string {
  if (prefix.length <= MAX_GENERATE_NAME_LENGTH) {
    return prefix;
  }

  return prefix.endsWith("-")
    ? `${prefix.slice(0, MAX_GENERATE_NAME_LENGTH - 1)}-`
    : prefix.slice(0, MAX_GENERATE_NAME_LENGTH);
}

/**
 * Clone of `draft` with `metadata.name` removed, `metadata.generateName` set
 * to `prefix` cut to the 58-char budget, and `metadata.namespace` pinned to
 * `namespace`. The input draft is not mutated.
 */
export function withGenerateName<T extends object>(draft: T, prefix: string, namespace: string): T {
  const cloned = structuredClone(draft) as Record<string, unknown>;

  const metadata = (cloned.metadata ?? {}) as Record<string, unknown>;
  delete metadata.name;
  metadata.generateName = fitGenerateName(prefix);
  metadata.namespace = namespace;
  cloned.metadata = metadata;

  return cloned as T;
}

/**
 * Replace `spec.params` with `userParams` merged over the draft's own
 * (user wins, sorted). Mutates and returns `draft`.
 */
export function mergeDraftParams<T extends object>(
  draft: T,
  userParams: Readonly<Record<string, string>> | undefined
): T {
  const target = draft as Record<string, unknown>;
  const spec = (target.spec ?? {}) as Record<string, unknown>;
  const defaults = Array.isArray(spec.params) ? (spec.params as PipelineParam[]) : undefined;
  spec.params = mergeParams(defaults, userParams);
  target.spec = spec;

  return draft;
}

/**
 * Clone the helper-built draft and apply the start procedure's pre-create
 * mutations:
 *   - Replace `metadata.name` with `metadata.generateName` so the apiserver
 *     assigns the suffix; the response carries the populated `metadata.name`.
 *   - Pin `metadata.namespace` to the user-requested namespace.
 *   - Merge user labels over draft labels (user wins).
 *   - Merge user params over Pipeline defaults (user wins, sorted).
 *
 * The function is pure: the input draft is not mutated.
 */
export function prepareStartDraft(
  baseDraft: PipelineRunDraft,
  pipelineName: string,
  namespace: string,
  userParams: Readonly<Record<string, string>> | undefined,
  userLabels: Readonly<Record<string, string>> | undefined
): PipelineRunDraft {
  const cloned = withGenerateName(baseDraft, `${pipelineName}-run-`, namespace) as unknown as Record<string, unknown>;

  const metadata = cloned.metadata as Record<string, unknown>;
  metadata.labels = mergeLabels(metadata.labels as Record<string, string | undefined> | undefined, userLabels);

  return mergeDraftParams(cloned, userParams) as unknown as PipelineRunDraft;
}

/**
 * Returns the TriggerTemplate label value if the Pipeline carries one,
 * undefined otherwise. Empty strings are treated as absent.
 */
export function getTriggerTemplateLabel(pipeline: Pipeline): string | undefined {
  const value = pipeline.metadata?.labels?.[pipelineLabels.triggerTemplate];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
