import escapeRegExp from "lodash/escapeRegExp";
import {
  FINDING_SEARCH_MAX_LENGTH,
  type NamespacePlace,
  type RuntimeEnvironment,
  type ScanFinding,
} from "@my-project/shared";
import { FINDING_STATE_LABELS, NO_VALUE } from "./constants";

/** "Fix available", with the version where the scanner fills it. */
export function formatFix(finding: Pick<ScanFinding, "fixAvailable" | "fixVersion">): string {
  if (finding.fixVersion) {
    return `Fix available: ${finding.fixVersion}`;
  }
  if (finding.fixAvailable === true) {
    return "Fix available";
  }
  if (finding.fixAvailable === false) {
    return "No fix";
  }
  return NO_VALUE;
}

/** Triage states of a finding, in display order. Empty when no flag is set. */
export function getFindingStates(
  finding: Pick<ScanFinding, "falsePositive" | "outOfScope" | "riskAccepted" | "mitigated" | "underReview">
): string[] {
  const states: string[] = [];
  if (finding.falsePositive) states.push(FINDING_STATE_LABELS.falsePositive);
  if (finding.outOfScope) states.push(FINDING_STATE_LABELS.outOfScope);
  if (finding.riskAccepted) states.push(FINDING_STATE_LABELS.riskAccepted);
  // DefectDojo marks a false positive and an out of scope finding mitigated as well.
  if (finding.mitigated && !finding.falsePositive && !finding.outOfScope) states.push(FINDING_STATE_LABELS.mitigated);
  if (finding.underReview) states.push("Under review");
  return states;
}

/**
 * An id of the finding that opens a list holding it: the Vulnerabilities list opens on Active and its Search matches
 * the title (contains, any case) and takes at most `FINDING_SEARCH_MAX_LENGTH` characters.
 */
export function isLinkableVulnerabilityId(finding: Pick<ScanFinding, "active" | "title">, id: string): boolean {
  const trimmed = id.trim();
  return (
    finding.active &&
    trimmed !== "" &&
    trimmed.length <= FINDING_SEARCH_MAX_LENGTH &&
    finding.title.toLowerCase().includes(trimmed.toLowerCase())
  );
}

export function findingName({ vulnerabilityIds, title }: Pick<ScanFinding, "vulnerabilityIds" | "title">): string {
  return vulnerabilityIds.length > 0 ? vulnerabilityIds.join(", ") : title;
}

/** The file of a finding with its line, where the scanner gives them. */
export function formatLocation(finding: Pick<ScanFinding, "filePath" | "line">): string {
  if (!finding.filePath) {
    return NO_VALUE;
  }
  return finding.line ? `${finding.filePath}:${finding.line}` : finding.filePath;
}

/**
 * The title of a finding without its file path, where a scanner writes the path into the title ("Secret Detected in
 * /app/x.env - Id"). The path and the word before it, "in" or "Found in", go, and the gap closes. A title without the
 * exact path stays whole, as does a title that is nothing but the path. For display only: no query reads it.
 */
export function ruleLabel({ title, filePath }: Pick<ScanFinding, "title" | "filePath">): string {
  if (!filePath || !title.includes(filePath)) {
    return title;
  }

  const path = escapeRegExp(filePath);
  const label = title
    .replace(new RegExp(String.raw`(?:^|\s+)(?:(?:Found in|in)\s+)?${path}(?![\w./-])`), " ")
    .replaceAll(/\s{2,}/g, " ")
    .trim();
  return label === "" ? title : label;
}

function formatIso(iso: string | null | undefined, format: (date: Date) => string): string | null {
  const date = iso ? new Date(iso) : null;
  return date && !Number.isNaN(date.getTime()) ? format(date) : null;
}

/** Date and time of an upload in the browser's locale. */
export function formatScanTime(iso: string | null): string {
  return (
    formatIso(iso, (date) => date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })) ?? NO_VALUE
  );
}

/** The date of an upload without its time, in the browser's locale and time zone: "Dec 1, 2026"; `null` without one. */
export function uploadDate(iso: string | null | undefined): string | null {
  return formatIso(iso, (date) => date.toLocaleDateString(undefined, { dateStyle: "medium" }));
}

/** `uploadDate`, or a dash where there is no date to print. */
export function formatUploadDate(iso: string | null | undefined): string {
  return uploadDate(iso) ?? NO_VALUE;
}

export function findingsFailed({ data, isError }: { data: { state: string } | undefined; isError: boolean }): boolean {
  return (data === undefined && isError) || data?.state === "unreachable" || data?.state === "notConfigured";
}

/** "in-cluster / demo-dev". */
export function placeLabel({ cluster, namespace }: NamespacePlace): string {
  return `${cluster} / ${namespace}`;
}

export function environmentLabel({ cdPipeline, stage }: Pick<RuntimeEnvironment, "cdPipeline" | "stage">): string {
  return `${cdPipeline} / ${stage}`;
}

/** The two name one Environment: the same Deployment and the same Environment of it. */
export function isSameEnvironment(
  a: Pick<RuntimeEnvironment, "cdPipeline" | "stage">,
  b: Pick<RuntimeEnvironment, "cdPipeline" | "stage">
): boolean {
  return a.cdPipeline === b.cdPipeline && a.stage === b.stage;
}

export function labelledLinkProps(label: string, text?: string) {
  return { text: text ?? label, iconOnly: text === undefined, "aria-label": label, title: label, className: "w-auto" };
}
