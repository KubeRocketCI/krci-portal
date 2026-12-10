import {
  countSeverities,
  DEFECTDOJO_LEVEL_SCAN_TYPES,
  DEFECTDOJO_SEVERITIES,
  NO_FINDING_COUNTS,
  totalOf,
  type DefectDojoScanType,
  type FindingsSummary,
  type FindingsSummaryPart,
  type SeverityCounts,
  type VulnerabilitiesSummaryRequest,
} from "@my-project/shared";
import {
  countFindings,
  type DefectDojoFindingsQuery,
  type DefectDojoResult,
} from "../../../clients/defectDojo/index.js";
import { mapWithConcurrency } from "../../../utils/mapWithConcurrency/index.js";
import { COUNT_CONCURRENCY } from "../codebaseFindings/compose.js";
import type { PlatformFacts } from "./facts.js";
import { openRows, readMostSevere, scopeOf, type ListScope, type PlatformListKind } from "./list.js";
import type { PlatformFindingsSource } from "./source.js";

const RUNTIME_SCAN_TYPE = DEFECTDOJO_LEVEL_SCAN_TYPES.runtime[0];

interface Counted {
  counts: SeverityCounts;
  total: number;
  truncated: boolean;
}

/** What `newestOnly` counts: nothing, so the part is what its newest open test says. */
const NOT_COUNTED: Counted = { counts: NO_FINDING_COUNTS, total: 0, truncated: false };

export interface SummaryOptions {
  /** Reads the newest open test of each part and no count: the date of a list that has no row. */
  newestOnly?: boolean;
}

/** A scan type DefectDojo holds nothing of: no figure, no date. */
const NO_SCAN_DATA = {
  state: "noScanData",
  counts: NO_FINDING_COUNTS,
  total: 0,
  lastUpload: null,
  truncated: false,
} as const;

/** Triaged Runtime findings outlive the close of their test: the most severe ones are read, and those of open tests counted. */
async function countTriaged(
  source: PlatformFindingsSource,
  query: DefectDojoFindingsQuery
): Promise<DefectDojoResult<Counted>> {
  const read = await readMostSevere(source, { ...query, withTests: true });
  if (read.state !== "data") {
    return read;
  }

  const rows = read.data.pages.flatMap(openRows);
  const counts = countSeverities(rows.map(({ finding }) => finding.severity));
  return { state: "data", data: { counts, total: rows.length, truncated: read.data.truncated } };
}

/** The findings of the scope by severity: one count for each, as many as the list of the scope would list. */
async function countBySeverity(
  source: PlatformFindingsSource,
  query: DefectDojoFindingsQuery
): Promise<DefectDojoResult<Counted>> {
  const results = await mapWithConcurrency(DEFECTDOJO_SEVERITIES, COUNT_CONCURRENCY, async (severity) => ({
    severity,
    result: await countFindings(source, { ...query, severities: [severity] }),
  }));

  const counts = { ...NO_FINDING_COUNTS };
  for (const { severity, result } of results) {
    if (result.state !== "data") {
      return result;
    }
    counts[severity] = result.data;
  }
  return { state: "data", data: { counts, total: totalOf(counts), truncated: false } };
}

/** What a part with no finding is: an open test makes it clean, closed tests only make it not running. */
async function readEmptyPart(
  source: PlatformFindingsSource,
  scope: ListScope,
  scanType: DefectDojoScanType
): Promise<DefectDojoResult<Pick<FindingsSummaryPart, "state" | "lastUpload">>> {
  const newest = await source.newestOpenTest({ tags: scope.testTags.all, anyTags: scope.testTags.any, scanType });
  if (newest.state === "noScanData") {
    return { state: "data", data: NO_SCAN_DATA };
  }
  if (newest.state !== "data") {
    return newest;
  }
  return {
    state: "data",
    data:
      newest.data.open === null
        ? { state: "notRunning", lastUpload: null }
        : { state: "clean", lastUpload: newest.data.open.updated },
  };
}

/** A part with no finding to show: what its newest open test says, over the counts that were read. */
async function readPartWithoutFinding(
  source: PlatformFindingsSource,
  scope: ListScope,
  scanType: DefectDojoScanType,
  { counts, total, truncated }: Counted = NOT_COUNTED
): Promise<DefectDojoResult<FindingsSummaryPart>> {
  const empty = await readEmptyPart(source, scope, scanType);
  return empty.state === "data"
    ? { state: "data", data: { scanType, counts, total, truncated, ...empty.data } }
    : empty;
}

async function readPart(
  source: PlatformFindingsSource,
  scope: ListScope,
  request: VulnerabilitiesSummaryRequest,
  scanType: DefectDojoScanType,
  { newestOnly = false }: SummaryOptions
): Promise<DefectDojoResult<FindingsSummaryPart>> {
  if (newestOnly) {
    return readPartWithoutFinding(source, scope, scanType);
  }

  const query: DefectDojoFindingsQuery = {
    scope: { testTags: scope.testTags },
    // A Runtime scope holds its scan type in its tags; a CI scope names one.
    scanTypes: request.level === "runtime" ? [] : [scanType],
    state: request.state,
  };

  const counted =
    request.level === "runtime" && request.state !== "active"
      ? await countTriaged(source, query)
      : await countBySeverity(source, query);
  if (counted.state === "noScanData") {
    return { state: "data", data: { scanType, ...NO_SCAN_DATA } };
  }
  if (counted.state !== "data") {
    return counted;
  }

  const { counts, total, truncated } = counted.data;
  if (total > 0) {
    return { state: "data", data: { scanType, state: "data", counts, total, lastUpload: null, truncated } };
  }

  return readPartWithoutFinding(source, scope, scanType, counted.data);
}

/**
 * The counts of the scope of a list: one part for each scan type of its level, never added to each other. A part
 * counts what the list of the same scope lists, so the figure of a tile is the total of the list it filters.
 */
export async function readFindingsSummary(
  source: PlatformFindingsSource,
  facts: PlatformFacts,
  request: VulnerabilitiesSummaryRequest,
  kind: PlatformListKind,
  options: SummaryOptions = {}
): Promise<FindingsSummary> {
  const scope = scopeOf(request, facts, kind);
  const scanTypes = request.level === "runtime" ? [RUNTIME_SCAN_TYPE] : scope.scanTypes;

  const parts = await Promise.all(scanTypes.map((scanType) => readPart(source, scope, request, scanType, options)));
  const data: FindingsSummaryPart[] = [];
  for (const part of parts) {
    if (part.state === "notConfigured" || part.state === "unreachable") {
      return { state: part.state };
    }
    if (part.state === "data") {
      data.push(part.data);
    }
  }
  return { state: "data", parts: data };
}
