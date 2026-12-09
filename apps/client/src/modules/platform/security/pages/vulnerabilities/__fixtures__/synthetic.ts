// SYNTHETIC data: derived from the recording of the testbed, not recorded from it. Only for states the testbed does not
// hold.
import {
  NO_FINDING_COUNTS,
  PLATFORM_LIST_DEFAULT_PAGE_SIZE,
  TRIAGED_RUNTIME_SCAN_LIMIT,
  totalOf,
  type FindingsSummary,
  type FindingsSummaryPart,
  type PlatformFinding,
} from "@my-project/shared";
import { recordedPage, type RecordedPage } from "./seed";

export const SYNTHETIC_TRIAGED_TOTAL = TRIAGED_RUNTIME_SCAN_LIMIT;

/** The list of a recording, which holds data. */
function dataList(recorded: RecordedPage) {
  const { output } = recorded.list;
  if (output.state !== "data") {
    throw new Error("The recording holds no data");
  }
  return output;
}

/**
 * The false positive Runtime list as the server answers when DefectDojo holds more triaged findings than
 * `TRIAGED_RUNTIME_SCAN_LIMIT`: a full page of the recorded false positive, and `truncated`.
 */
export function syntheticTruncatedTriaged(): RecordedPage {
  const recorded = recordedPage("runtimeFalsePositive");
  const output = dataList(recorded);
  const [template] = output.findings;
  if (template === undefined) {
    throw new Error("The recording holds no false positive Runtime finding");
  }

  const findings = Array.from({ length: PLATFORM_LIST_DEFAULT_PAGE_SIZE }, (_, index): PlatformFinding => {
    const id = `CVE-2098-${String(index).padStart(5, "0")}`;

    return {
      ...template,
      title: `${id} Synthetic-PKG ${index}`,
      vulnerabilityIds: [id],
      url: `https://defectdojo.example.test/finding/synthetic-${index}`,
    };
  });

  return {
    ...recorded,
    list: { ...recorded.list, output: { ...output, total: SYNTHETIC_TRIAGED_TOTAL, findings, truncated: true } },
  };
}

function part(scanType: FindingsSummaryPart["scanType"], rest: Partial<FindingsSummaryPart> = {}): FindingsSummaryPart {
  return { scanType, state: "data", counts: NO_FINDING_COUNTS, total: 0, lastUpload: null, truncated: false, ...rest };
}

function withSummary(recorded: RecordedPage, parts: FindingsSummaryPart[]): RecordedPage {
  const output: FindingsSummary = { state: "data", parts };
  return { ...recorded, summary: { ...recorded.summary, output } };
}

function withEmptyList(recorded: RecordedPage): RecordedPage {
  const output = { ...dataList(recorded), total: 0, findings: [], truncated: false };
  return { ...recorded, list: { ...recorded.list, output } };
}

/** The Runtime scan has run and every finding of the state is gone: its tiles give way to the Clean chip. */
export function syntheticClean(state: "active" | "falsePositive" = "active"): RecordedPage {
  const recorded = withEmptyList(recordedPage(state === "active" ? "runtimeDefault" : "runtimeFalsePositive"));
  return withSummary(recorded, [part("Trivy Operator Scan", { state: "clean", lastUpload: "2026-12-07T04:12:09Z" })]);
}

/** The scan of the scope has tests, and none of them is open. */
export function syntheticNotRunning(): RecordedPage {
  return withSummary(withEmptyList(recordedPage("runtimeDefault")), [
    part("Trivy Operator Scan", { state: "notRunning" }),
  ]);
}

/** Image with one scan drawn: the other scan has never reported for the project, and the list holds the one's findings. */
export function syntheticImageOneScan(): RecordedPage {
  const recorded = recordedPage("imageCodebase");
  const { output } = recorded.summary;
  const trivy = output.state === "data" ? output.parts.find((item) => item.scanType === "Trivy Scan") : undefined;
  if (trivy === undefined) {
    throw new Error("The recording holds no Trivy Scan part");
  }

  const list = dataList(recorded);
  const findings = list.findings.filter((finding) => finding.scanType === trivy.scanType);
  const withList = { ...recorded, list: { ...recorded.list, output: { ...list, findings, total: findings.length } } };
  return withSummary(withList, [trivy, part("Anchore Grype", { state: "noScanData" })]);
}

/** A triaged Runtime scope above the read limit: the counts are floors, and the least severe one prints "N+". */
export function syntheticTruncatedSummary(): RecordedPage {
  const recorded = syntheticTruncatedTriaged();
  return withSummary(recorded, [
    part("Trivy Operator Scan", {
      counts: { Critical: 7, High: TRIAGED_RUNTIME_SCAN_LIMIT - 7, Medium: 0, Low: 0, Info: 0 },
      total: TRIAGED_RUNTIME_SCAN_LIMIT,
      truncated: true,
    }),
  ]);
}

const CORE_COUNTS = { Critical: 412, High: 5_230, Medium: 8_100, Low: 4_100, Info: 2_158 };

export const SYNTHETIC_CORE_TOTAL = totalOf(CORE_COUNTS);

/** The size of the core installation: the default Runtime list over about 20,000 active findings. */
export function syntheticCoreVolume(): RecordedPage {
  const recorded = recordedPage("runtimeDefault");
  const list = { ...recorded.list, output: { ...dataList(recorded), total: SYNTHETIC_CORE_TOTAL } };
  return withSummary({ ...recorded, list }, [
    part("Trivy Operator Scan", { counts: CORE_COUNTS, total: SYNTHETIC_CORE_TOTAL }),
  ]);
}
