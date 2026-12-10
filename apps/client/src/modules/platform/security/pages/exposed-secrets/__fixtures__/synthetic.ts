// SYNTHETIC data: derived from the recording of the testbed, not recorded from it. Only for states the testbed does not
// hold.
import {
  NO_FINDING_COUNTS,
  PLATFORM_LIST_DEFAULT_PAGE_SIZE,
  TRIAGED_RUNTIME_SCAN_LIMIT,
  totalOf,
  type FindingsSummaryPart,
  type PlatformFinding,
  type PlatformFindingsList,
  type SeverityCounts,
} from "@my-project/shared";
import {
  recordedDate,
  recordedList,
  recordedPage,
  recordedReads,
  recordedSummary,
  type CodeScenario,
  type RecordedList,
  type RecordedPage,
  type RecordedSummary,
  type RuntimeScenario,
  type Scenario,
} from "./seed";

export const SYNTHETIC_TRIAGED_TOTAL = TRIAGED_RUNTIME_SCAN_LIMIT;

/** The counts of the cut Runtime list: the most severe findings first, so the least severe one that has a row is cut. */
export const SYNTHETIC_TRIAGED_COUNTS: SeverityCounts = {
  ...NO_FINDING_COUNTS,
  Critical: 150,
  High: 200,
  Medium: SYNTHETIC_TRIAGED_TOTAL - 150 - 200,
};

/** The total of the Code list: two full pages and part of a third. */
export const SYNTHETIC_CODE_TOTAL = 2 * PLATFORM_LIST_DEFAULT_PAGE_SIZE + 5;

/** The size of the core installation: one page of a Runtime list that holds these counts. */
export const SYNTHETIC_CORE_COUNTS: SeverityCounts = {
  Critical: 214,
  High: 1920,
  Medium: 6105,
  Low: 8641,
  Info: 3120,
};
export const SYNTHETIC_CORE_TOTAL = totalOf(SYNTHETIC_CORE_COUNTS);

type ListData = Extract<PlatformFindingsList, { state: "data" }>;

function recordedData(scenario: Scenario): { list: RecordedList; output: ListData; template: PlatformFinding } {
  const list = recordedList(scenario);
  const { output } = list;
  if (output.state !== "data" || output.findings.length === 0) {
    throw new Error(`The recording of ${scenario} holds no finding`);
  }
  return { list, output, template: output.findings[0] };
}

/** A full page of copies of a recorded finding, each with its own title and link. */
function pageOf(template: PlatformFinding, name: string): PlatformFinding[] {
  return Array.from({ length: PLATFORM_LIST_DEFAULT_PAGE_SIZE }, (_, index) => ({
    ...template,
    title: `Synthetic ${name} rule ${index}`,
    url: `https://defectdojo.example.test/finding/synthetic-${name}-${index}`,
  }));
}

/** The recorded read, with the part it answers changed. */
function withPart(read: RecordedSummary, patch: Partial<FindingsSummaryPart>): RecordedSummary {
  if (read.output.state !== "data") {
    throw new Error("The recorded read holds no part");
  }
  return { ...read, output: { ...read.output, parts: read.output.parts.map((part) => ({ ...part, ...patch })) } };
}

const emptyList = (list: RecordedList): RecordedList => {
  const { output } = list;
  if (output.state !== "data") {
    throw new Error("The recorded list holds no data");
  }
  return { ...list, output: { ...output, total: 0, findings: [] } };
};

/**
 * The false positive Runtime list as the server answers when DefectDojo holds more triaged findings than
 * `TRIAGED_RUNTIME_SCAN_LIMIT`: a full page of the recorded false positive, and `truncated`, with the counts of its
 * most severe findings.
 */
export function syntheticTruncatedTriaged(): RecordedPage {
  const { list, output, template } = recordedData("runtimeTriaged");

  return {
    ...recordedPage({ code: "codeTriaged", runtime: "runtimeTriaged" }),
    runtime: {
      ...list,
      output: { ...output, total: SYNTHETIC_TRIAGED_TOTAL, findings: pageOf(template, "runtime"), truncated: true },
    },
    summaries: [
      ...recordedReads("codeTriaged"),
      withPart(recordedSummary("runtimeTriaged"), {
        counts: SYNTHETIC_TRIAGED_COUNTS,
        total: SYNTHETIC_TRIAGED_TOTAL,
        truncated: true,
      }),
    ],
  };
}

/** The size of the core installation: the first page of the Runtime list, and the counts of the whole list. */
export function syntheticCoreVolume(): RecordedPage {
  const { list, output, template } = recordedData("runtimeDefault");

  return {
    ...recordedPage({ code: "codeDefault", runtime: "runtimeDefault" }),
    runtime: { ...list, output: { ...output, total: SYNTHETIC_CORE_TOTAL, findings: pageOf(template, "volume") } },
    summaries: [
      ...recordedReads("codeDefault"),
      withPart(recordedSummary("runtimeDefault"), { counts: SYNTHETIC_CORE_COUNTS, total: SYNTHETIC_CORE_TOTAL }),
    ],
  };
}

/** The page of these scenarios with the Runtime list emptied: the scan data exists, only no finding of the state. */
function withEmptyRuntime(scenarios: { code: CodeScenario; runtime: RuntimeScenario }): RecordedPage {
  return {
    ...recordedPage(scenarios),
    runtime: emptyList(recordedList(scenarios.runtime)),
    summaries: [...recordedReads(scenarios.code), recordedDate(scenarios.runtime)],
  };
}

/** The Runtime list of the default scope when no secret is active: the scan data exists and every finding is triaged. */
export const syntheticRuntimeClean = (): RecordedPage =>
  withEmptyRuntime({ code: "codeNoActive", runtime: "runtimeDefault" });

/** The same, under False positive. */
export const syntheticRuntimeCleanTriaged = (): RecordedPage =>
  withEmptyRuntime({ code: "codeNoTriaged", runtime: "runtimeTriaged" });

/** A Runtime scope whose every container has stopped: its tests are closed, so it has no finding and no date. */
export function syntheticRuntimeNotRunning(): RecordedPage {
  return {
    ...withEmptyRuntime({ code: "codeDefault", runtime: "runtimeDefault" }),
    summaries: [
      ...recordedReads("codeDefault"),
      withPart(recordedDate("runtimeDefault"), { state: "notRunning", lastUpload: null }),
    ],
  };
}

/** The second page of a Code list with more findings than a page holds; the Runtime list as recorded. */
export function syntheticCodeSecondPage(): RecordedPage {
  const { list, output, template } = recordedData("codeDefault");

  return {
    ...recordedPage({ code: "codeDefault", runtime: "runtimeDefault" }),
    code: {
      input: { ...list.input, page: 1 },
      output: { ...output, total: SYNTHETIC_CODE_TOTAL, findings: pageOf(template, "code") },
    },
    summaries: [
      withPart(recordedSummary("codeDefault"), {
        counts: { ...NO_FINDING_COUNTS, [template.severity]: SYNTHETIC_CODE_TOTAL },
        total: SYNTHETIC_CODE_TOTAL,
      }),
      ...recordedReads("runtimeDefault"),
    ],
  };
}
