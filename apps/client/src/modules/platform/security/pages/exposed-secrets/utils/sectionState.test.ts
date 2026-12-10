import { NO_FINDING_COUNTS, type ExposedSecretsRequest, type FindingsSummaryPart } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { recordedList } from "../__fixtures__/seed";
import {
  outageOf,
  sectionStateOf,
  showsCrossLink,
  showsList,
  type SectionAnswers,
  type SectionState,
} from "./sectionState";

const input = recordedList("runtimeDefault").input;
const codeInput = recordedList("codeDefault").input;

const part = (patch: Partial<FindingsSummaryPart> = {}): FindingsSummaryPart => ({
  scanType: "Trivy Operator Scan",
  state: "data",
  counts: { ...NO_FINDING_COUNTS, High: 2 },
  total: 2,
  lastUpload: null,
  truncated: false,
  ...patch,
});

function answers(patch: Partial<SectionAnswers> = {}): SectionAnswers {
  return { input: input as ExposedSecretsRequest, part: part(), readsDate: false, failure: undefined, ...patch };
}

describe("sectionStateOf", () => {
  it("is Mitigated where Runtime is not asked for: no request, no part", () => {
    expect(sectionStateOf(answers({ input: null, part: undefined }))).toEqual({ kind: "mitigated" });
  });

  it("draws the tiles of a part with findings", () => {
    expect(sectionStateOf(answers())).toEqual({ kind: "tiles", part: part() });
  });

  it("is Clean, with its date, for a part with no finding", () => {
    const clean = part({ state: "clean", total: 0, counts: NO_FINDING_COUNTS, lastUpload: "2026-12-01T10:00:00Z" });

    expect(sectionStateOf(answers({ part: clean }))).toEqual({ kind: "status", part: clean });
  });

  it("is Not running at Runtime, and has no scan data at Code, where a scan has only closed tests", () => {
    const notRunning = part({ state: "notRunning", total: 0, counts: NO_FINDING_COUNTS });

    expect(sectionStateOf(answers({ part: notRunning }))).toEqual({ kind: "status", part: notRunning });
    expect(sectionStateOf(answers({ input: codeInput, part: notRunning }))).toEqual({ kind: "noScanData" });
  });

  it("has no scan data when the part says so", () => {
    expect(
      sectionStateOf(answers({ part: part({ state: "noScanData", total: 0, counts: NO_FINDING_COUNTS }) }))
    ).toEqual({ kind: "noScanData" });
  });

  describe("without a part", () => {
    it("loads while the list or the count is read, and shows the list's spinner", () => {
      expect(sectionStateOf(answers({ part: undefined }))).toEqual({ kind: "loading", showList: true });
    });

    it("loads while the date of a list with no row is read, and draws no list: the answer is a chip", () => {
      expect(sectionStateOf(answers({ part: undefined, readsDate: true }))).toEqual({
        kind: "loading",
        showList: false,
      });
    });

    it("fails with the message of the read that failed with no answer", () => {
      expect(sectionStateOf(answers({ part: undefined, failure: "Forbidden" }))).toEqual({
        kind: "loadFailed",
        message: "Forbidden",
      });
    });
  });

  it("keeps the part there is when a later read fails", () => {
    expect(sectionStateOf(answers({ failure: "Timeout" }))).toEqual({ kind: "tiles", part: part() });
  });
});

describe("what a state draws", () => {
  const states: [string, SectionState, { list: boolean; link: boolean }][] = [
    ["tiles", { kind: "tiles", part: part() }, { list: true, link: true }],
    ["clean", { kind: "status", part: part({ state: "clean" }) }, { list: false, link: true }],
    ["not running", { kind: "status", part: part({ state: "notRunning" }) }, { list: false, link: false }],
    ["no scan data", { kind: "noScanData" }, { list: false, link: true }],
    ["loading", { kind: "loading", showList: true }, { list: true, link: false }],
    ["loading a status", { kind: "loading", showList: false }, { list: false, link: false }],
    ["load failed", { kind: "loadFailed", message: "x" }, { list: false, link: false }],
    ["mitigated", { kind: "mitigated" }, { list: false, link: false }],
  ];

  it.each(states)("%s", (_, state, expected) => {
    expect({ list: showsList(state), link: showsCrossLink(state) }).toEqual(expected);
  });
});

describe("outageOf", () => {
  it("is none while the answers are data, no scan data or missing", () => {
    expect(outageOf(["data", undefined, "noScanData"])).toBeNull();
  });

  it("takes any answer of any read: the list, the counts or the date", () => {
    expect(outageOf(["data", "unreachable"])).toBe("unreachable");
    expect(outageOf([undefined, "notConfigured"])).toBe("notConfigured");
  });

  it("says not connected before unreachable", () => {
    expect(outageOf(["unreachable", "notConfigured"])).toBe("notConfigured");
  });
});
