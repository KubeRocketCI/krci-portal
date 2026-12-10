import {
  DEFECTDOJO_MAX_PAGE_SIZE,
  PLATFORM_LIST_DEFAULT_PAGE_SIZE,
  TRIAGED_RUNTIME_SCAN_LIMIT,
  type DefectDojoFindingState,
  type DefectDojoLevel,
  type RuntimeReportKind,
} from "@my-project/shared";
import { Code, Package, type LucideIcon } from "lucide-react";
import { ENTITY_ICON } from "@/k8s/constants/entity-icons";

/** Shown in place of a value that does not exist. A count that is missing is never shown as 0. */
export const NO_VALUE = "—";

/** Header cell of the tables of scans and findings. */
export const HEAD_CLASS = "bg-muted text-muted-foreground px-3 py-2 text-xs font-medium";

/** Body cell of the scan tables, vertically centered. */
export const CELL_CLASS = "px-3 py-2 align-middle";

export const PLATFORM_LIST_PAGE_SIZES = [10, PLATFORM_LIST_DEFAULT_PAGE_SIZE, 50, DEFECTDOJO_MAX_PAGE_SIZE];

export interface LevelMeta {
  label: string;
  icon: LucideIcon;
  subject: string;
  /** `noScanSentence` reads "The {producer} has not reported {findings} for …". */
  producer: string;
  findings: string;
}

const SCAN_PRODUCER = "CI security scan";

export const LEVEL_META: Record<DefectDojoLevel, LevelMeta> = {
  code: {
    label: "Code",
    icon: Code,
    subject: "Source code of a branch",
    producer: SCAN_PRODUCER,
    findings: "Code findings",
  },
  image: {
    label: "Image",
    icon: Package,
    subject: "Images built from a branch",
    producer: SCAN_PRODUCER,
    findings: "Image findings",
  },
  runtime: {
    label: "Runtime",
    icon: ENTITY_ICON.stage,
    subject: "Containers running in an Environment",
    producer: "security operator",
    findings: "Runtime findings",
  },
};

/** Said where the exposed secrets come from a list that was cut. */
export const SECRETS_TRUNCATED_NOTE = `More than ${TRIAGED_RUNTIME_SCAN_LIMIT} exposed secrets: the ones past that count as vulnerabilities.`;

/** Said where a Runtime part is not asked for under Mitigated. */
export const RUNTIME_WITHOUT_MITIGATED_NOTE =
  "Runtime findings have no Mitigated state: closing a scan mitigates all of its findings.";

export const FINDING_STATE_LABELS: Record<DefectDojoFindingState, string> = {
  active: "Active",
  mitigated: "Mitigated",
  falsePositive: "False positive",
  outOfScope: "Out of scope",
  riskAccepted: "Risk accepted",
};

export const RUNTIME_REPORT_KIND_LABELS: Record<RuntimeReportKind, string> = {
  vulnerabilityreport: "Vulnerabilities",
  exposedsecretreport: "Exposed secrets",
};

/** The words of the DefectDojo states in every findings view; a clean scan is `noFindings` in the full views and
 * `clean` in the one-line ones. */
export const DEFECTDOJO_STATE_TEXT = {
  notConfigured: "DefectDojo is not connected",
  unreachable: "DefectDojo is unreachable",
  loadFailed: "Failed to load security findings",
  noScanData: "No scan data",
  notRunning: "Not running",
  noFindings: "No findings",
  clean: "Clean",
} as const;

/** The chip word of each state of the security status element. */
export const STATUS_WORDS = {
  notConfigured: "Not connected",
  unreachable: "Unreachable",
  loadFailed: "Failed to load",
  noScanData: DEFECTDOJO_STATE_TEXT.noScanData,
  notRunning: DEFECTDOJO_STATE_TEXT.notRunning,
  clean: DEFECTDOJO_STATE_TEXT.clean,
} as const;

export const LOADING_STATUS_LABEL = "Loading security status";
