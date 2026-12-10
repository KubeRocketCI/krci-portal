import {
  countSeverities,
  DEFECTDOJO_LEVEL_SCAN_TYPES,
  NO_FINDING_COUNTS,
  SECRET_SCAN_TYPES,
  type DefectDojoScanType,
  type ExposedSecretsRequest,
  type FindingsSummaryPart,
  type PlatformFindingsList,
} from "@my-project/shared";

export type SecretsLevel = ExposedSecretsRequest["level"];

/** The one scan type of each section. */
export const SECRET_SCAN_TYPE: Record<SecretsLevel, DefectDojoScanType> = {
  code: SECRET_SCAN_TYPES[0],
  runtime: DEFECTDOJO_LEVEL_SCAN_TYPES.runtime[0],
};

/**
 * The counts of the scope, from the rows of its list: no summary is asked. The rows are the scope when no severity
 * narrows the list and the page holds every finding of the scope, uncut. `null` otherwise. A list with no row is not
 * counted: whether it is clean, not running or has no scan is the scan's to say. `answer` is the list's own answer, not
 * the page of an earlier request, and `undefined` before it has one.
 */
export function partFromRows(
  answer: PlatformFindingsList | undefined,
  input: ExposedSecretsRequest
): FindingsSummaryPart | null {
  if (
    answer?.state !== "data" ||
    input.severity !== undefined ||
    answer.truncated ||
    answer.total === 0 ||
    answer.findings.length !== answer.total
  ) {
    return null;
  }

  return {
    scanType: SECRET_SCAN_TYPE[input.level],
    state: "data",
    counts: countSeverities(answer.findings.map(({ severity }) => severity)),
    total: answer.total,
    lastUpload: null,
    truncated: false,
  };
}

/**
 * The part of a scope with no scan, when its list says so: the list is the only read that can. Once a severity is set
 * the list answers a plain empty list, so the section keeps this part instead of asking the counts to learn it again.
 */
export function partFromNoScan(
  answer: PlatformFindingsList | undefined,
  input: ExposedSecretsRequest
): FindingsSummaryPart | null {
  if (answer?.state !== "noScanData") {
    return null;
  }
  return {
    scanType: SECRET_SCAN_TYPE[input.level],
    state: "noScanData",
    counts: { ...NO_FINDING_COUNTS },
    total: 0,
    lastUpload: null,
    truncated: false,
  };
}

export function listPartOf(answer: PlatformFindingsList | undefined, input: ExposedSecretsRequest) {
  return partFromRows(answer, input) ?? partFromNoScan(answer, input);
}

export const hasNoTiles = (part: FindingsSummaryPart | undefined): boolean =>
  part !== undefined && part.state !== "data";

export type SectionRead = "summary" | "date" | null;

/**
 * What the section reads besides its list. `listPart` is what the list itself says of its scope (`listPartOf`).
 *
 * - A list with no severity and no row asks the date, once the list has answered.
 * - A list with no severity whose rows are not the scope (more than a page, or cut) asks the counts.
 * - A severity is set: the rows no longer hold the scope. The counts of a scope the page counted from its rows are
 *   asked once, the first press, and kept by the scope: a later press asks nothing. A scope the page has not counted
 *   (the page opened with a severity in the URL) asks them with the list. A settled scope keeps its state and asks
 *   nothing.
 */
export function readOf(
  input: ExposedSecretsRequest | null,
  answer: PlatformFindingsList | undefined,
  listPart: FindingsSummaryPart | null,
  kept: FindingsSummaryPart | undefined
): SectionRead {
  if (input === null) {
    return null;
  }
  if (input.severity !== undefined) {
    return listPart === null && !hasNoTiles(kept) ? "summary" : null;
  }
  if (answer?.state !== "data") {
    return null;
  }
  if (answer.total === 0) {
    return "date";
  }
  return listPart === null ? "summary" : null;
}
