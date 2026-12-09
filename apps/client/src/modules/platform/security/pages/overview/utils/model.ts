import {
  ATTENTION_SEVERITIES,
  CODEBASE_SCAN_LEVELS,
  NO_FINDING_COUNTS,
  DEFECTDOJO_LEVEL_SCAN_TYPES,
  SECRET_SCAN_TYPES,
  VERDICTS,
  compareEntityRank,
  compareOverviewNamespaces,
  findingsVerdict,
  needsAttention,
  newestDate,
  totalOf,
  verdictBucket,
  type CodebaseScanLevel,
  type DefectDojoScanType,
  type DefectDojoSeverity,
  type FindingCandidate,
  type FindingsVerdict,
  type OverviewCodebase,
  type OverviewNamespace,
  type OverviewScan,
  type RankedEntity,
  type SeverityCounts,
  type VerdictBucket,
  type VerdictPart,
} from "@my-project/shared";
import { ALL, type LevelOrAll } from "@/modules/platform/security/components/defectdojo/FindingFilter/types";
import { placeLabel } from "@/modules/platform/security/components/defectdojo/utils";

/** Rows of a sub-group, and of the Runtime block, that a level block shows. */
export const ATTENTION_ROWS = 5;

export type ScanVerdict = FindingsVerdict<OverviewScan>;

export const isSecretScanType = (scanner: string) => (SECRET_SCAN_TYPES as readonly string[]).includes(scanner);

export interface ProjectEntry {
  name: string;
  known: boolean;
  defaultBranch: string | null;
  /** The scans of its default branch. */
  scans: readonly OverviewScan[];
  /** `null` at both levels without a default branch: the project has no verdict, and counts only in N. */
  verdicts: Record<CodebaseScanLevel, ScanVerdict | null>;
}

/** In the order of the answer, which puts an own image before a third-party one of equal counts. */
function candidates(
  scans: readonly OverviewScan[],
  projectScans: readonly OverviewScan[]
): FindingCandidate<OverviewScan>[] {
  return scans.map((scan) => ({
    name: [scan.ref.scanner, scan.ref.image].filter(Boolean).join(" "),
    order: projectScans.indexOf(scan),
    counts: scan.counts,
    lastUpload: scan.date,
    ref: scan,
  }));
}

/** Code: its vulnerabilities and, apart, its exposed secrets. Image: one kind, the most severe of its scans. */
function levelVerdict(scans: readonly OverviewScan[], level: CodebaseScanLevel): ScanVerdict {
  const ofLevel = scans.filter((scan) => scan.ref.level === level);
  if (level === "image") {
    return findingsVerdict({ vulnerabilities: candidates(ofLevel, scans) });
  }
  return findingsVerdict({
    vulnerabilities: candidates(
      ofLevel.filter((scan) => !isSecretScanType(scan.ref.scanner)),
      scans
    ),
    secrets: candidates(
      ofLevel.filter((scan) => isSecretScanType(scan.ref.scanner)),
      scans
    ),
  });
}

export function projectEntry({ codebase, known, defaultBranch, scans }: OverviewCodebase): ProjectEntry {
  const judged = defaultBranch !== null;
  return {
    name: codebase,
    known,
    defaultBranch,
    scans,
    verdicts: {
      code: judged ? levelVerdict(scans, "code") : null,
      image: judged ? levelVerdict(scans, "image") : null,
    },
  };
}

/** The exposed secrets of a namespace product with an exposed-secrets scan; `null` without one. */
export const scannedSecrets = ({ product }: OverviewNamespace) => (product?.secretsScanned ? product.secrets : null);

export interface NamespaceEntry {
  row: OverviewNamespace;
  /** The namespace, with its cluster in front when the scope holds more than one cluster. */
  name: string;
  verdict: FindingsVerdict;
}

export interface NamespaceEntryOptions {
  withCluster: boolean;
  /** The list of exposed secrets was cut at the read limit. */
  secretsTruncated: boolean;
}

/**
 * A product without a runtime test, open or closed, is no scan data: Clean needs a date. Without an exposed-secrets
 * scan the secrets kind has no candidate.
 */
export function namespaceEntry(
  row: OverviewNamespace,
  { withCluster, secretsTruncated }: NamespaceEntryOptions
): NamespaceEntry {
  const { product } = row;
  const name = withCluster ? placeLabel(row) : row.namespace;
  if (product === null || (product.lastUpload === null && !product.notRunning)) {
    return { row, name, verdict: findingsVerdict({ vulnerabilities: [], secrets: [] }) };
  }

  const candidate = (counts: SeverityCounts, truncated = false): FindingCandidate => ({
    name,
    counts,
    running: !product.notRunning,
    lastUpload: product.lastUpload,
    truncated,
  });
  return {
    row,
    name,
    verdict: findingsVerdict({
      vulnerabilities: [candidate(product.vulnerabilities)],
      secrets: product.secretsScanned ? [candidate(product.secrets, secretsTruncated)] : [],
    }),
  };
}

export interface LevelSummary {
  /** N: every entity in view, a project without a verdict too. */
  total: number;
  /** K: the entities whose verdict is Critical or High. */
  attention: number;
  /** The entities by verdict; a project without a verdict is in none. */
  buckets: Record<VerdictBucket, number>;
  lastUpload: string | null;
}

const ATTENTION_BUCKETS = new Set<VerdictBucket>(ATTENTION_SEVERITIES);

function summaryOf(verdicts: readonly (FindingsVerdict<unknown> | null)[]): LevelSummary {
  const buckets = Object.fromEntries(VERDICTS.map((bucket) => [bucket, 0])) as Record<VerdictBucket, number>;
  for (const verdict of verdicts) {
    if (verdict) buckets[verdictBucket(verdict)] += 1;
  }
  return {
    total: verdicts.length,
    attention: ATTENTION_SEVERITIES.reduce((sum, severity) => sum + buckets[severity], 0),
    buckets,
    lastUpload: newestDate(verdicts.map((verdict) => verdict?.lastUpload ?? null)),
  };
}

/** A project under one tool: the most severe default-branch scan of that tool. */
export interface ProjectRow {
  entry: ProjectEntry;
  /** The default branch the project is judged by. */
  branch: string;
  scan: OverviewScan;
  part: VerdictPart<OverviewScan>;
}

export interface ToolGroup {
  tool: DefectDojoScanType;
  /** The worst `ATTENTION_ROWS` of the projects whose scan by the tool has an active Critical or High finding. */
  rows: ProjectRow[];
}

export interface ScanLevelBlock {
  level: CodebaseScanLevel;
  summary: LevelSummary;
  /** A group per tool with an attention row, in the order of the level's tools. */
  groups: ToolGroup[];
  /** The largest Critical plus High of its rows: the bars of the block share one scale. */
  scale: number;
}

const attentionTotal = (counts: Readonly<SeverityCounts>) =>
  ATTENTION_SEVERITIES.reduce((sum, severity) => sum + counts[severity], 0);

const scaleOf = (totals: readonly number[]) => Math.max(1, ...totals);

const byRank =
  <Row>(entityOf: (row: Row) => RankedEntity) =>
  (a: Row, b: Row) =>
    compareEntityRank(entityOf(a), entityOf(b));

function toolRows(entries: readonly ProjectEntry[], level: CodebaseScanLevel, tool: DefectDojoScanType): ProjectRow[] {
  return entries
    .flatMap((entry): ProjectRow[] => {
      if (entry.defaultBranch === null) return [];
      const scans = entry.scans.filter((scan) => scan.ref.level === level && scan.ref.scanner === tool);
      const part = findingsVerdict({ vulnerabilities: candidates(scans, entry.scans) }).vulnerabilities;
      return part?.ref && needsAttention(part.counts)
        ? [{ entry, branch: entry.defaultBranch, scan: part.ref, part }]
        : [];
    })
    .sort(byRank((row) => ({ name: row.entry.name, verdict: { vulnerabilities: row.part } })))
    .slice(0, ATTENTION_ROWS);
}

export function scanLevelBlock(entries: readonly ProjectEntry[], level: CodebaseScanLevel): ScanLevelBlock {
  const groups = DEFECTDOJO_LEVEL_SCAN_TYPES[level].flatMap((tool): ToolGroup[] => {
    const rows = toolRows(entries, level, tool);
    return rows.length === 0 ? [] : [{ tool, rows }];
  });

  return {
    level,
    summary: summaryOf(entries.map((entry) => entry.verdicts[level])),
    groups,
    scale: scaleOf(groups.flatMap((group) => group.rows.map((row) => attentionTotal(row.part.counts)))),
  };
}

export interface RuntimeBlock {
  level: "runtime";
  summary: LevelSummary;
  /** The worst `ATTENTION_ROWS` of the namespaces whose verdict is Critical or High. */
  rows: NamespaceEntry[];
  /** The exposed secrets of the namespaces in view; `truncated`: the list of secrets was cut at the read limit. */
  secrets: { count: number; truncated: boolean };
  /** The largest Critical plus High vulnerabilities of its rows: the bars share one scale. */
  scale: number;
}

export function runtimeBlock(entries: readonly NamespaceEntry[], secretsTruncated: boolean): RuntimeBlock {
  const rows = entries
    .filter((entry) => ATTENTION_BUCKETS.has(verdictBucket(entry.verdict)))
    .sort(byRank((entry) => ({ name: entry.name, verdict: entry.verdict })))
    .slice(0, ATTENTION_ROWS);
  const count = entries.reduce((sum, { row }) => sum + totalOf(scannedSecrets(row) ?? NO_FINDING_COUNTS), 0);

  return {
    level: "runtime",
    summary: summaryOf(entries.map((entry) => entry.verdict)),
    rows,
    secrets: { count, truncated: secretsTruncated && count > 0 },
    scale: scaleOf(rows.map(({ row }) => (row.product ? attentionTotal(row.product.vulnerabilities) : 0))),
  };
}

/**
 * What a level block shows: no match without an entity in view; its rows; no scan data when every entity with a
 * verdict has none; else one line, also when no entity has a verdict (no default branch is known), which the Projects
 * tab then says per project.
 */
export function blockShape({ total, attention, buckets }: LevelSummary): "rows" | "line" | "noScanData" | "noMatch" {
  if (total === 0) return "noMatch";
  if (attention > 0) return "rows";
  const judged = Object.values(buckets).reduce((sum, count) => sum + count, 0);
  return judged > 0 && buckets["No scan data"] === judged ? "noScanData" : "line";
}

/** The image a project row names: a scan of an image that is not the project's own. */
export function thirdPartyImage(scan: OverviewScan): string | null {
  return scan.ref.level === "image" && scan.ownImage === false ? scan.ref.image : null;
}

/** The levels a Level value keeps in view, Code before Image. */
export function levelsInView(level: LevelOrAll): {
  scanLevels: CodebaseScanLevel[];
  runtime: boolean;
} {
  return {
    scanLevels: CODEBASE_SCAN_LEVELS.filter((scanLevel) => level === ALL || scanLevel === level),
    runtime: level === ALL || level === "runtime",
  };
}

const hasSeverity = (counts: Readonly<SeverityCounts>, severity: DefectDojoSeverity) => counts[severity] > 0;

/**
 * The namespaces of the clusters in view that the filters keep, in the order of the server; under a severity those
 * that have it, re-ranked by it.
 */
export function namespacesInView(
  rows: readonly OverviewNamespace[],
  { clusters, namespace, severity }: { clusters: readonly string[]; namespace?: string; severity?: DefectDojoSeverity }
): OverviewNamespace[] {
  const kept = rows.filter(
    (row) =>
      clusters.includes(row.cluster) &&
      (namespace === undefined || row.namespace === namespace) &&
      (severity === undefined ||
        (row.product !== null &&
          !row.product.notRunning &&
          (hasSeverity(row.product.vulnerabilities, severity) ||
            hasSeverity(scannedSecrets(row) ?? NO_FINDING_COUNTS, severity))))
  );
  return severity === undefined ? kept : kept.sort(compareOverviewNamespaces(severity));
}

export function projectsInView(
  entries: readonly ProjectEntry[],
  {
    levels,
    codebase,
    severity,
  }: { levels: readonly CodebaseScanLevel[]; codebase?: string; severity?: DefectDojoSeverity }
): ProjectEntry[] {
  return entries.filter(
    (entry) =>
      (codebase === undefined || entry.name === codebase) &&
      (severity === undefined ||
        entry.scans.some((scan) => levels.includes(scan.ref.level) && hasSeverity(scan.counts, severity)))
  );
}
