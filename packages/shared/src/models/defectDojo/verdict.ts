import {
  DEFECTDOJO_SEVERITIES,
  isSecretScanType,
  type CodebaseScanLevel,
  type DefectDojoSeverity,
  type RuntimeState,
  type SeverityCounts,
} from "./constants.js";
import type { CodebaseScanRef } from "./types.js";
import { hasActiveFindings, mostSevereFindingFirst } from "./utils.js";

/** The severities that ask for action now. */
export const ATTENTION_SEVERITIES = ["Critical", "High"] as const satisfies readonly DefectDojoSeverity[];

export interface WorstSeverity {
  severity: DefectDojoSeverity;
  count: number;
}

/** The first severity of `DEFECTDOJO_SEVERITIES` (most severe first) with an active finding; `null` for none. */
export function worstOf(counts: Readonly<SeverityCounts>): WorstSeverity | null {
  const severity = DEFECTDOJO_SEVERITIES.find((candidate) => counts[candidate] > 0);
  return severity ? { severity, count: counts[severity] } : null;
}

/** An active Critical or High finding: the rule of "K of N need attention". */
export function needsAttention(counts: Readonly<SeverityCounts>): boolean {
  return ATTENTION_SEVERITIES.some((severity) => counts[severity] > 0);
}

/**
 * One scan or container of one report kind, mapped by the caller from its own answer: the verdict knows no procedure's
 * schema. `counts` is `null` where there is no report of this kind. `running: false` is a closed container, never
 * counted. `ref` is the caller's own handle (the Environment, the scan), carried back on the part: a name is never
 * parsed. `truncated`: the list of findings was cut at the read limit; the server cuts one read per answer, so a
 * caller sets it on every candidate that came from the cut read.
 */
export interface FindingCandidate<Ref = null> {
  name: string;
  counts: Readonly<SeverityCounts> | null;
  running?: boolean;
  lastUpload?: string | null;
  truncated?: boolean;
  ref?: Ref;
  /** Of equal counts the lower order comes first, before the name: the order of the caller's answer. Default 0. */
  order?: number;
}

const compareCounts = mostSevereFindingFirst();

/** By code unit, not `localeCompare`: the server and every browser order the same way. */
export function compareNames(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

const ROW_GROUP = { active: 0, clean: 1, notRunning: 2, noScanData: 3 } as const;

function rowGroup(candidate: FindingCandidate<unknown>): number {
  if (candidate.running === false) return ROW_GROUP.notRunning;
  if (candidate.counts === null) return ROW_GROUP.noScanData;
  return hasActiveFindings(candidate.counts) ? ROW_GROUP.active : ROW_GROUP.clean;
}

/**
 * The order of the rows of a list: candidates with an active finding first, by `mostSevereFindingFirst` (Critical
 * first, then High, Medium, Low, Info; the larger count first), then Clean, Not running and No scan data; within each
 * group, by `order`, then by name. Unlike `mostSevereScan`, equal counts are ordered.
 */
export function compareCandidates(a: FindingCandidate<unknown>, b: FindingCandidate<unknown>): number {
  const group = rowGroup(a);
  const byGroup = group - rowGroup(b);
  if (byGroup !== 0) return byGroup;
  const byCounts = group === ROW_GROUP.active && a.counts && b.counts ? compareCounts(a.counts, b.counts) : 0;
  return byCounts || (a.order ?? 0) - (b.order ?? 0) || compareNames(a.name, b.name);
}

/** The scan or container that represents its report kind. `worst: null`: the part is clean. */
export interface VerdictPart<Ref = null> {
  name: string;
  counts: Readonly<SeverityCounts>;
  worst: WorstSeverity | null;
  lastUpload: string | null;
  truncated: boolean;
  ref: Ref | null;
}

export type VerdictKind = "vulnerabilities" | "secrets";

/**
 * A target's verdict. Each part comes from the most severe running candidate of its kind, never from a sum; `null`
 * when the kind has no running report. `secrets` is left out when the input has no secrets kind (Image), so that a
 * level without the kind is not told "no scan data". `worst` is the more severe part's worst severity. `lastUpload` is
 * the newest upload of the counted candidates, not the part's: equal parts are picked by `order`, then by name.
 */
export interface FindingsVerdict<Ref = null> {
  state: RuntimeState;
  vulnerabilities: VerdictPart<Ref> | null;
  secrets?: VerdictPart<Ref> | null;
  worst: (WorstSeverity & { kind: VerdictKind }) | null;
  lastUpload: string | null;
}

export interface VerdictInput<Ref = null> {
  vulnerabilities: readonly FindingCandidate<Ref>[];
  /** Left out: the level has no exposed-secrets kind. An empty list: the kind exists and has no scan. */
  secrets?: readonly FindingCandidate<Ref>[];
}

const isCounted = <Ref>(
  candidate: FindingCandidate<Ref>
): candidate is FindingCandidate<Ref> & {
  counts: Readonly<SeverityCounts>;
} => candidate.running !== false && candidate.counts !== null;

function partOf<Ref>(candidates: readonly FindingCandidate<Ref>[]): VerdictPart<Ref> | null {
  const [first] = candidates.filter(isCounted).sort(compareCandidates);
  if (!first) return null;

  return {
    name: first.name,
    counts: first.counts,
    worst: worstOf(first.counts),
    lastUpload: first.lastUpload ?? null,
    truncated: first.truncated ?? false,
    ref: first.ref ?? null,
  };
}

/** The more severe of the two parts; the vulnerabilities part on a tie. */
export function moreSeverePart<Ref>(
  verdict: Pick<FindingsVerdict<Ref>, "vulnerabilities" | "secrets">
): { kind: VerdictKind; part: VerdictPart<Ref> } | null {
  const { vulnerabilities, secrets } = verdict;
  if (vulnerabilities && secrets) {
    return compareCounts(secrets.counts, vulnerabilities.counts) < 0
      ? { kind: "secrets", part: secrets }
      : { kind: "vulnerabilities", part: vulnerabilities };
  }
  if (vulnerabilities) return { kind: "vulnerabilities", part: vulnerabilities };
  if (secrets) return { kind: "secrets", part: secrets };
  return null;
}

/** The newest of the dates that parse; `null` for none. */
export function newestDate(dates: readonly (string | null | undefined)[]): string | null {
  let newest: { at: number; value: string } | null = null;
  for (const value of dates) {
    const at = value ? Date.parse(value) : Number.NaN;
    if (value && !Number.isNaN(at) && (newest === null || at > newest.at)) newest = { at, value };
  }
  return newest?.value ?? null;
}

function newestUpload(candidates: readonly FindingCandidate<unknown>[]): string | null {
  return newestDate(candidates.map((candidate) => candidate.lastUpload));
}

/**
 * The verdict of one target (a level of a project, an Environment, an Application, a namespace) from one list per
 * report kind. Its state: No scan data without a candidate; Not running when every candidate is closed; No scan data
 * when no running candidate has a report; Data when a part has an active finding; else Clean.
 */
export function findingsVerdict<Ref = null>({ vulnerabilities, secrets }: VerdictInput<Ref>): FindingsVerdict<Ref> {
  const all = [...vulnerabilities, ...(secrets ?? [])];
  const counted = all.filter(isCounted);
  const parts = {
    vulnerabilities: partOf(vulnerabilities),
    ...(secrets === undefined ? {} : { secrets: partOf(secrets) }),
  };
  const severe = moreSeverePart(parts);
  const worst = severe?.part.worst ? { kind: severe.kind, ...severe.part.worst } : null;

  let state: RuntimeState;
  if (all.length > 0 && all.every((candidate) => candidate.running === false)) state = "notRunning";
  else if (counted.length === 0) state = "noScanData";
  else state = worst ? "data" : "clean";

  return { state, ...parts, worst, lastUpload: newestUpload(counted) };
}

/** A scan as the verdict of its level reads it. */
export interface VerdictScan {
  ref: CodebaseScanRef;
  counts: Readonly<SeverityCounts>;
  date: string;
}

/** Each scan as a candidate, the scan its `ref`; of equal counts the scan earlier in `inOrder`, the caller's answer. */
export function scanCandidates<Scan extends VerdictScan>(
  scans: readonly Scan[],
  inOrder: readonly Scan[]
): FindingCandidate<Scan>[] {
  return scans.map((scan) => ({
    name: [scan.ref.scanner, scan.ref.image].filter(Boolean).join(" "),
    order: inOrder.indexOf(scan),
    counts: scan.counts,
    lastUpload: scan.date,
    ref: scan,
  }));
}

/**
 * The verdict of a level of scans. Code: its vulnerabilities and, apart, its exposed secrets. Image: its most severe
 * scan.
 */
export function scanLevelVerdict<Scan extends VerdictScan>(
  scans: readonly Scan[],
  level: CodebaseScanLevel
): FindingsVerdict<Scan> {
  const ofLevel = scans.filter((scan) => scan.ref.level === level);
  if (level === "image") {
    return findingsVerdict({ vulnerabilities: scanCandidates(ofLevel, scans) });
  }
  return findingsVerdict({
    vulnerabilities: scanCandidates(
      ofLevel.filter((scan) => !isSecretScanType(scan.ref.scanner)),
      scans
    ),
    secrets: scanCandidates(
      ofLevel.filter((scan) => isSecretScanType(scan.ref.scanner)),
      scans
    ),
  });
}

/** The buckets a verdict bar draws, in its order: the five severities, then Clean. */
export const BAR_VERDICTS = [...DEFECTDOJO_SEVERITIES, "Clean"] as const;

/** Every bucket of the targets of a list. No scan data and Not running stay outside the bar, as figures. */
export const VERDICTS = [...BAR_VERDICTS, "No scan data", "Not running"] as const;

export type VerdictBucket = (typeof VERDICTS)[number];

/** The bucket a target counts in: No scan data or Not running by its state, else its worst severity or Clean. */
export function verdictBucket(verdict: Pick<FindingsVerdict<unknown>, "state" | "worst">): VerdictBucket {
  if (verdict.state === "noScanData") return "No scan data";
  if (verdict.state === "notRunning") return "Not running";
  return verdict.worst?.severity ?? "Clean";
}

export interface RankedEntity {
  name: string;
  verdict: Pick<FindingsVerdict<unknown>, "vulnerabilities" | "secrets">;
}

/**
 * The order of ranked rows (the Findings Overview): by the more severe of the two parts, its count at its worst
 * severity, then its next severities, then the name; an entity with no part comes last. `compareNamespaceFindings`
 * ranks by Critical, High and the total instead.
 */
export function compareEntityRank(a: RankedEntity, b: RankedEntity): number {
  const countsA = moreSeverePart(a.verdict)?.part.counts ?? null;
  const countsB = moreSeverePart(b.verdict)?.part.counts ?? null;
  if (countsA === null || countsB === null) {
    return Number(countsA === null) - Number(countsB === null) || compareNames(a.name, b.name);
  }
  return compareCounts(countsA, countsB) || compareNames(a.name, b.name);
}
