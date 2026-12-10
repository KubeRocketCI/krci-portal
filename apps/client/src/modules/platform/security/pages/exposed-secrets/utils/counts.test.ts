import type { ExposedSecretsRequest, FindingsSummaryPart, PlatformFindingsList } from "@my-project/shared";
import { NO_FINDING_COUNTS } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { recordedList, recordedSummary, type Scenario } from "../__fixtures__/seed";
import testbed from "../__fixtures__/testbed.json";
import { hasNoTiles, listPartOf, partFromNoScan, partFromRows, readOf } from "./counts";

const SCENARIOS = Object.keys(testbed.lists) as Scenario[];

type ListData = Extract<PlatformFindingsList, { state: "data" }>;

function recorded(scenario: Scenario) {
  const { input, output } = recordedList(scenario);
  return { input, answer: output };
}

/** A list of `total` findings of the first finding of the default Runtime list, `shown` of them on the page. */
function listOf(total: number, shown: number, patch: Partial<ListData> = {}): ListData {
  const { output } = recordedList("runtimeDefault");
  if (output.state !== "data") {
    throw new Error("The recording of the default Runtime list holds no data");
  }
  return { ...output, total, findings: Array.from({ length: shown }, () => output.findings[0]), ...patch };
}

const runtimeInput = (patch: Partial<Extract<ExposedSecretsRequest, { level: "runtime" }>> = {}) =>
  ({ ...recordedList("runtimeDefault").input, ...patch }) as ExposedSecretsRequest;

const dataPart = (patch: Partial<FindingsSummaryPart> = {}): FindingsSummaryPart => ({
  scanType: "Trivy Operator Scan",
  state: "data",
  counts: { ...NO_FINDING_COUNTS, High: 3 },
  total: 3,
  lastUpload: null,
  truncated: false,
  ...patch,
});

describe("partFromRows: the counts of a list, from the rows it loaded", () => {
  const WITH_ROWS = SCENARIOS.filter((scenario) => {
    const { input, output } = recordedList(scenario);
    return input.severity === undefined && output.state === "data" && output.total > 0;
  });

  it("covers the recorded lists that hold rows", () => {
    expect(WITH_ROWS).toEqual(
      expect.arrayContaining(["codeDefault", "codeTriaged", "codeMitigated", "runtimeDefault", "runtimeTriaged"])
    );
  });

  it.each(WITH_ROWS)("equals the summary the server answered for %s", (scenario) => {
    const { input, answer } = recorded(scenario);
    const summary = recordedSummary(scenario).output;

    expect(summary.state === "data" && summary.parts).toEqual([partFromRows(answer, input)]);
  });

  it.each(["codeSeverity", "runtimeSeverity"] as const)(
    "counts nothing while a severity narrows the list: the rows of %s are not its scope",
    (scenario) => {
      const { input, answer } = recorded(scenario);

      expect(partFromRows(answer, input)).toBeNull();
    }
  );

  it.each(["codeNoActive", "codeNoMatch", "codeNoScanData", "runtimeNoMatch", "runtimeNoScanData"] as const)(
    "counts nothing of %s, which has no row to count",
    (scenario) => {
      const { input, answer } = recorded(scenario);

      expect(partFromRows(answer, input)).toBeNull();
    }
  );

  it("counts nothing of a list with no answer, and of an answer that is no data", () => {
    const input = runtimeInput();

    expect(partFromRows(undefined, input)).toBeNull();
    expect(partFromRows({ state: "unreachable" }, input)).toBeNull();
  });

  it("counts nothing when the scope is more than a page: the page is not the scope", () => {
    const input = runtimeInput({ pageSize: 25 });

    expect(partFromRows(listOf(26, 25), input)).toBeNull();
    expect(partFromRows(listOf(25, 25), input)).toMatchObject({ state: "data", total: 25 });
  });

  it("counts nothing of a page that is not the first one: its rows are not all of the scope", () => {
    expect(partFromRows(listOf(10, 0), runtimeInput({ page: 1 }))).toBeNull();
  });

  it("counts nothing of a list that was cut at the read limit", () => {
    expect(partFromRows(listOf(3, 3, { truncated: true }), runtimeInput())).toBeNull();
  });

  it("counts every severity of the rows and names the scan of the section", () => {
    const part = partFromRows(listOf(3, 3), runtimeInput());

    expect(part).toEqual({
      scanType: "Trivy Operator Scan",
      state: "data",
      counts: { ...NO_FINDING_COUNTS, [listOf(3, 3).findings[0].severity]: 3 },
      total: 3,
      lastUpload: null,
      truncated: false,
    });
    expect(partFromRows(recorded("codeDefault").answer, recorded("codeDefault").input)?.scanType).toBe("Gitleaks Scan");
  });
});

describe("partFromNoScan: a scope with no scan, from its list", () => {
  it("is the part of a scope the list says has no scan, named by the scan of the section", () => {
    expect(partFromNoScan({ state: "noScanData" }, runtimeInput())).toEqual({
      scanType: "Trivy Operator Scan",
      state: "noScanData",
      counts: NO_FINDING_COUNTS,
      total: 0,
      lastUpload: null,
      truncated: false,
    });
    const { input, answer } = recorded("codeNoScanData");
    expect(partFromNoScan(answer, input)).toMatchObject({ scanType: "Gitleaks Scan", state: "noScanData" });
  });

  it("is none for any other answer and for no answer", () => {
    const input = runtimeInput();

    expect(partFromNoScan(listOf(2, 2), input)).toBeNull();
    expect(partFromNoScan({ state: "unreachable" }, input)).toBeNull();
    expect(partFromNoScan(undefined, input)).toBeNull();
  });
});

describe("listPartOf: what the list itself says of its scope", () => {
  it("is the counts of the rows where they are the scope, and no scan where the list says so", () => {
    expect(listPartOf(listOf(2, 2), runtimeInput())).toMatchObject({ state: "data", total: 2 });
    expect(listPartOf({ state: "noScanData" }, runtimeInput())).toMatchObject({ state: "noScanData" });
  });

  it("is none otherwise", () => {
    expect(listPartOf(undefined, runtimeInput())).toBeNull();
    expect(listPartOf(listOf(0, 0), runtimeInput())).toBeNull();
  });
});

describe("hasNoTiles", () => {
  it.each(["clean", "notRunning", "noScanData"] as const)("is true of a part that is %s: it has no tiles", (state) => {
    expect(hasNoTiles(dataPart({ state }))).toBe(true);
  });

  it("is false of a part with findings, and of no part", () => {
    expect(hasNoTiles(dataPart())).toBe(false);
    expect(hasNoTiles(undefined)).toBe(false);
  });
});

describe("readOf: what a section reads besides its list", () => {
  const read = (
    input: ExposedSecretsRequest | null,
    answer: PlatformFindingsList | undefined,
    kept?: FindingsSummaryPart
  ) => readOf(input, answer, input && listPartOf(answer, input), kept);

  it("reads nothing before the list has answered, and nothing for a list that is not asked for", () => {
    expect(read(runtimeInput(), undefined)).toBeNull();
    expect(read(null, listOf(2, 2))).toBeNull();
  });

  it("reads nothing where the rows are the scope: 0 requests", () => {
    expect(read(runtimeInput(), listOf(2, 2))).toBeNull();
  });

  it("asks the date of a list with no row: one request", () => {
    expect(read(runtimeInput(), listOf(0, 0))).toBe("date");
  });

  it("asks the counts of a list that passes a page or was cut", () => {
    expect(read(runtimeInput(), listOf(26, 25))).toBe("summary");
    expect(read(runtimeInput(), listOf(25, 25, { truncated: true }))).toBe("summary");
  });

  it("reads nothing of a scope that has no scan", () => {
    expect(read(runtimeInput(), { state: "noScanData" })).toBeNull();
  });

  describe("when a severity is set", () => {
    const pressed = runtimeInput({ severity: "High" });

    it("asks the counts once of a scope that was counted from its rows: the first press", () => {
      expect(read(pressed, listOf(2, 2), dataPart())).toBe("summary");
    });

    it("keeps asking them, from the cache, once the counts are the kept part: a second press is 0 requests", () => {
      expect(read(pressed, listOf(1, 1), dataPart({ total: 3 }))).toBe("summary");
    });

    it("asks them with the list where the page opened with a severity: no part was kept", () => {
      expect(read(pressed, undefined)).toBe("summary");
    });

    it("asks nothing of a scope whose own list says it has no scan", () => {
      expect(read(pressed, { state: "noScanData" })).toBeNull();
    });

    it.each(["clean", "notRunning", "noScanData"] as const)("asks nothing of a scope that was %s", (state) => {
      expect(read(pressed, listOf(0, 0), dataPart({ state }))).toBeNull();
    });
  });
});
