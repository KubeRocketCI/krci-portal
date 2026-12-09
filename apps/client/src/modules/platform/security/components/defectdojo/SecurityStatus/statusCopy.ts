import {
  DEFECTDOJO_SEVERITIES,
  hasActiveFindings,
  totalOf,
  worstOf,
  type SeverityCounts,
  type VerdictKind,
} from "@my-project/shared";
import { formatCount } from "@/core/utils/format/count";
import { describeCountsLine } from "../../shared/counts";
import { DEFECTDOJO_STATE_TEXT, SECRETS_TRUNCATED_NOTE, STATUS_WORDS } from "../constants";
import { NOT_RUNNING_TOOLTIP, noScanSentence, secretsLabel } from "../copy";
import { uploadDate } from "../utils";
import type { SecurityStatusValue, StatusTooltipOptions, TipLine } from "./types";

type DataValue = Extract<SecurityStatusValue, { state: "data" }>;
type NoScanDataValue = Extract<SecurityStatusValue, { state: "noScanData" }>;
type CleanValue = Extract<SecurityStatusValue, { state: "clean" }>;

const KIND_LABEL: Record<VerdictKind, string> = { vulnerabilities: "Vulnerabilities", secrets: "Exposed secrets" };

const plain = (text: string): TipLine => ({ kind: "plain", text });

/** "Vulnerabilities: High 2", then the place of the part where it has one. */
export function kindLine(kind: VerdictKind, body: string, where?: string): TipLine {
  const text = `${KIND_LABEL[kind]}: ${body}`;
  return { kind, text: where ? `${text} ${where}` : text };
}

/** The number of exposed secrets a status shows: 0 where there are none or no scan. */
export function secretsCount(value: Pick<DataValue, "secrets" | "secretsTotal">): number {
  return value.secrets ? totalOf(value.secrets) : (value.secretsTotal ?? 0);
}

/**
 * A status as it is drawn and told. A data status with no exposed secret is No scan data without a vulnerability
 * report, and Clean without an active finding.
 */
export function normalizeStatus<Value extends SecurityStatusValue>(value: Value): Value | NoScanDataValue | CleanValue {
  const status: SecurityStatusValue = value;
  if (status.state !== "data" || secretsCount(status) > 0) return value;
  if (status.counts === null) return { state: "noScanData" };
  return hasActiveFindings(status.counts) ? value : { state: "clean", lastUpload: status.lastUpload };
}

function cleanLines(lastUpload: string | null | undefined, showDate: boolean): TipLine[] {
  const date = uploadDate(lastUpload);
  if (!date) return [plain("No active findings")];
  return showDate ? [] : [plain(`No active findings · Last upload ${date}`)];
}

function secretsLine(value: DataValue, where: string | undefined): TipLine | null {
  if (value.secrets === null) return kindLine("secrets", "no scan data");
  if (value.secrets) {
    const counts = describeCountsLine(value.secrets);
    return counts ? kindLine("secrets", counts, where) : null;
  }
  return value.secretsTotal ? kindLine("secrets", formatCount(value.secretsTotal), where) : null;
}

function nonZeroSeverities(counts: Readonly<SeverityCounts>): number {
  return DEFECTDOJO_SEVERITIES.filter((severity) => counts[severity] > 0).length;
}

function dataLines(value: DataValue, { showDate = false, whereByKind }: StatusTooltipOptions): TipLine[] {
  const lines: TipLine[] = [];
  if (value.counts === null) {
    lines.push(kindLine("vulnerabilities", "no scan data"));
  } else if (hasActiveFindings(value.counts)) {
    lines.push(kindLine("vulnerabilities", describeCountsLine(value.counts), whereByKind?.vulnerabilities));
  } else {
    lines.push(kindLine("vulnerabilities", "none active"));
  }

  const secrets = secretsLine(value, whereByKind?.secrets);
  if (secrets) lines.push(secrets);
  const date = showDate ? null : uploadDate(value.lastUpload);
  if (date) lines.push(plain(`Last upload ${date}`));
  if (value.secretsTruncated && secretsCount(value) > 0) lines.push(plain(SECRETS_TRUNCATED_NOTE));

  const repeatsChip =
    lines.length === 1 &&
    value.counts !== null &&
    nonZeroSeverities(value.counts) === 1 &&
    !whereByKind?.vulnerabilities;

  return repeatsChip ? [] : lines;
}

/** What a status says in words where DefectDojo is off or down, or the request failed; `null` for every other state. */
export function stateSentence(value: SecurityStatusValue): string | null {
  switch (value.state) {
    case "notConfigured":
    case "unreachable":
      return `${DEFECTDOJO_STATE_TEXT[value.state]}.`;
    case "loadFailed":
      return value.message || null;
    default:
      return null;
  }
}

function ownLines(value: SecurityStatusValue, options: StatusTooltipOptions): TipLine[] {
  switch (value.state) {
    case "loading":
      return [];
    case "notConfigured":
    case "unreachable":
    case "loadFailed": {
      const sentence = stateSentence(value);
      return sentence ? [plain(sentence)] : [];
    }
    case "noScanData":
      return [plain(noScanSentence(options.level, options.subject))];
    case "notRunning":
      return [plain(NOT_RUNNING_TOOLTIP)];
    case "clean":
      return cleanLines(value.lastUpload, options.showDate ?? false);
    case "data":
      return dataLines(value, options);
  }
}

/**
 * The lines of the tooltip of a status, one grammar for every state: counts first, one line per report kind, the
 * severities with a finding in bar order, a date only where the page prints none, then the note of a cut secrets
 * list. Empty where the tooltip would add nothing: then render none, and the trigger is no tab stop.
 */
export function statusTooltipLines(value: SecurityStatusValue, options: StatusTooltipOptions): TipLine[] {
  if (value.state === "loading") return [];
  return [...ownLines(normalizeStatus(value), options), ...(options.extraLines ?? []).slice(0, 1)];
}

/**
 * What the chips of a data or Clean status print, in order, digits plain: "High 2, 1 secret", "Clean, Dec 1, 2026".
 * The accessible name carries it after the caption. `date`: the date printed beside Clean.
 */
export function statusVisibleText(
  given: Extract<SecurityStatusValue, { state: "data" | "clean" }>,
  date: string | null
): string {
  const value = normalizeStatus(given);
  if (value.state === "noScanData") return STATUS_WORDS.noScanData;
  if (value.state === "clean") return [STATUS_WORDS.clean, date].filter(Boolean).join(", ");

  const worst = value.counts ? worstOf(value.counts) : null;
  const secrets = secretsCount(value);
  return [
    worst ? `${worst.severity} ${worst.count}` : null,
    secrets > 0 ? secretsLabel(secrets, value.secretsTruncated) : null,
  ]
    .filter(Boolean)
    .join(", ");
}
