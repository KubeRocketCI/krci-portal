import type {
  DependencyTrackComponent,
  DependencyTrackProject,
  Finding,
  FindingAnalysis,
  FindingVulnerability,
  PolicyViolation,
} from "@my-project/shared";

type WithOptional<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>;

// Dependency-Track leaves a field with no value out of its answer. An `Upstream` type marks such a field that the
// Portal needs as optional, and the function of that type fills it in.

export type UpstreamProject = WithOptional<DependencyTrackProject, "version">;
export type UpstreamComponent = WithOptional<DependencyTrackComponent, "version">;
export type UpstreamViolation = WithOptional<PolicyViolation, "analysis">;

export interface UpstreamFinding extends Omit<Finding, "analysis" | "vulnerability"> {
  analysis: WithOptional<FindingAnalysis, "state">;
  vulnerability: Omit<WithOptional<FindingVulnerability, "severity">, "aliases"> & { aliases?: UpstreamAlias[] };
}

/** One or more ids of the same vulnerability, each under the key of its source. */
type UpstreamAlias = Record<string, string>;

const ALIAS_SOURCES: Readonly<Record<string, string>> = {
  cveId: "NVD",
  ghsaId: "GITHUB",
  osvId: "OSV",
  snykId: "SNYK",
  sonatypeId: "OSSINDEX",
  vulnDbId: "VULNDB",
};

export function withVersion<T extends { version?: string }>(record: T): T & { version: string } {
  return { ...record, version: record.version ?? "" };
}

export function toViolation(upstream: UpstreamViolation): PolicyViolation {
  return { ...upstream, analysis: upstream.analysis ?? { analysisState: "NOT_SET", isSuppressed: false } };
}

export function toFinding(upstream: UpstreamFinding): Finding {
  const { analysis, vulnerability } = upstream;
  return {
    ...upstream,
    vulnerability: {
      ...vulnerability,
      severity: vulnerability.severity ?? "UNASSIGNED",
      aliases: toAliases(vulnerability.aliases ?? [], vulnerability.vulnId),
    },
    analysis: { ...analysis, state: analysis.state ?? "NOT_SET" },
  };
}

/** Dependency-Track 4 repeats an id in several items, and lists the id of the finding itself. */
function toAliases(upstream: UpstreamAlias[], ownId: string): NonNullable<FindingVulnerability["aliases"]> {
  const sources = new Map<string, string>();
  for (const [key, vulnId] of upstream.flatMap((item) => Object.entries(item))) {
    const source = ALIAS_SOURCES[key];
    if (source && vulnId !== ownId) sources.set(vulnId, source);
  }
  return Array.from(sources, ([vulnId, source]) => ({ source, vulnId }));
}
