import { NO_FINDING_COUNTS as NONE, type SeverityCounts } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { TESTBED_COUNTS as TESTBED } from "../../shared/__fixtures__/severityCounts";
import { SECRETS_TRUNCATED_NOTE } from "../constants";
import { formatUploadDate } from "../utils";
import { normalizeStatus, statusTooltipLines, statusVisibleText } from "./statusCopy";
import type { SecurityStatusValue, StatusTooltipOptions, TipLine } from "./types";

const SECRETS: SeverityCounts = { ...NONE, Critical: 1, High: 1 };
const UPLOAD = "2026-12-01T10:52:00Z";
/** The date as the host prints it: "Dec 1, 2026" in en-US. */
const DATE = formatUploadDate(UPLOAD);
const OPTIONS: StatusTooltipOptions = { level: "runtime", subject: "this Environment" };

const texts = (lines: TipLine[]) => lines.map((line) => line.text);
const lines = (value: SecurityStatusValue, options: Partial<StatusTooltipOptions> = {}) =>
  texts(statusTooltipLines(value, { ...OPTIONS, ...options }));

describe("statusTooltipLines: one row of the tooltip table each", () => {
  it("data, both kinds, secrets by severity: counts, secrets, date", () => {
    expect(lines({ state: "data", counts: TESTBED, secrets: SECRETS, lastUpload: UPLOAD })).toEqual([
      "Vulnerabilities: Critical 3 · High 4 · Medium 4 · Low 1 · Info 21",
      "Exposed secrets: Critical 1 · High 1",
      `Last upload ${DATE}`,
    ]);
  });

  it("data, vulnerabilities only: counts and date", () => {
    expect(lines({ state: "data", counts: { ...NONE, High: 2, Medium: 1, Info: 4 }, lastUpload: UPLOAD })).toEqual([
      "Vulnerabilities: High 2 · Medium 1 · Info 4",
      `Last upload ${DATE}`,
    ]);
  });

  it("data, one non-zero severity and no date to add: no tooltip", () => {
    expect(lines({ state: "data", counts: { ...NONE, High: 2 } })).toEqual([]);
  });

  it("data, secrets with no severity: their number", () => {
    expect(lines({ state: "data", counts: { ...NONE, High: 2, Medium: 1 }, secretsTotal: 1 })).toEqual([
      "Vulnerabilities: High 2 · Medium 1",
      "Exposed secrets: 1",
    ]);
  });

  it("data, no exposed-secrets scan", () => {
    expect(lines({ state: "data", counts: { ...NONE, High: 2, Medium: 1 }, secrets: null })).toEqual([
      "Vulnerabilities: High 2 · Medium 1",
      "Exposed secrets: no scan data",
    ]);
  });

  it("data, secrets only: none active, or no scan data without a vulnerability report", () => {
    expect(lines({ state: "data", counts: NONE, secrets: SECRETS })).toEqual([
      "Vulnerabilities: none active",
      "Exposed secrets: Critical 1 · High 1",
    ]);
    expect(lines({ state: "data", counts: null, secrets: SECRETS })).toEqual([
      "Vulnerabilities: no scan data",
      "Exposed secrets: Critical 1 · High 1",
    ]);
  });

  it("data, secrets truncated: the two lines, then the note as it is", () => {
    expect(lines({ state: "data", counts: NONE, secrets: { ...NONE, High: 500 }, secretsTruncated: true })).toEqual([
      "Vulnerabilities: none active",
      "Exposed secrets: High 500",
      SECRETS_TRUNCATED_NOTE,
    ]);
  });

  it("clean: nothing beside a printed date, else no active findings and the date after a middle dot", () => {
    expect(lines({ state: "clean", lastUpload: UPLOAD }, { showDate: true })).toEqual([]);
    expect(lines({ state: "clean", lastUpload: UPLOAD })).toEqual([`No active findings · Last upload ${DATE}`]);
    expect(lines({ state: "clean", lastUpload: null })).toEqual(["No active findings"]);
  });

  it("leaves out an upload that does not parse, rather than a dash", () => {
    expect(lines({ state: "clean", lastUpload: "not a date" })).toEqual(["No active findings"]);
    expect(lines({ state: "data", counts: { ...NONE, High: 2, Medium: 1 }, lastUpload: "not a date" })).toEqual([
      "Vulnerabilities: High 2 · Medium 1",
    ]);
  });

  it("data with nothing active reads as clean", () => {
    expect(lines({ state: "data", counts: NONE, lastUpload: UPLOAD })).toEqual([
      `No active findings · Last upload ${DATE}`,
    ]);
  });

  it("data with no vulnerability report and no exposed secret reads as No scan data, as the element draws it", () => {
    expect(lines({ state: "data", counts: null, secrets: null })).toEqual([
      "The security operator has not reported Runtime findings for this Environment.",
    ]);
  });

  it("noScanData: the sentence of noScanSentence", () => {
    expect(lines({ state: "noScanData" })).toEqual([
      "The security operator has not reported Runtime findings for this Environment.",
    ]);
    expect(lines({ state: "noScanData" }, { level: "code", subject: "this project" })).toEqual([
      "The CI security scan has not reported Code findings for this project.",
    ]);
  });

  it("the states without a figure: one sentence each, none for a failure without a message or while loading", () => {
    expect(lines({ state: "notRunning" })).toEqual(["Findings of stopped containers are not counted."]);
    expect(lines({ state: "notConfigured" })).toEqual(["DefectDojo is not connected."]);
    expect(lines({ state: "unreachable" })).toEqual(["DefectDojo is unreachable."]);
    expect(lines({ state: "loadFailed", message: "Forbidden: codebases is not allowed" })).toEqual([
      "Forbidden: codebases is not allowed",
    ]);
    expect(lines({ state: "loadFailed" })).toEqual([]);
    expect(lines({ state: "loading" })).toEqual([]);
  });

  it("opens each counts line with the icon of its kind", () => {
    const built = statusTooltipLines({ state: "data", counts: TESTBED, secrets: SECRETS, lastUpload: UPLOAD }, OPTIONS);

    expect(built.map((line) => line.kind)).toEqual(["vulnerabilities", "secrets", "plain"]);
  });
});

/** Every line the grammar builds: both kinds, the date and the note of a cut secrets list. */
const FULL: SecurityStatusValue = {
  state: "data",
  counts: TESTBED,
  secrets: SECRETS,
  secretsTruncated: true,
  lastUpload: UPLOAD,
};

describe("statusTooltipLines: the grammar", () => {
  const EVERY_VALUE: SecurityStatusValue[] = [
    { state: "loading" },
    { state: "notConfigured" },
    { state: "unreachable" },
    { state: "loadFailed", message: "Forbidden" },
    { state: "noScanData" },
    { state: "notRunning" },
    { state: "clean", lastUpload: UPLOAD },
    FULL,
    { state: "data", counts: null, secretsTotal: 600, secretsTruncated: true, lastUpload: UPLOAD },
  ];

  it("builds at most 4 lines in any state", () => {
    for (const value of EVERY_VALUE) expect(lines(value).length).toBeLessThanOrEqual(4);
    expect(lines(FULL)).toHaveLength(4);
  });

  it("prints no caption and no scope in any state", () => {
    for (const value of EVERY_VALUE) {
      for (const line of lines(value)) expect(line).not.toMatch(/^(Code|Image|Runtime) · |containers of/);
    }
  });

  it("ends the line of a kind with its whereByKind suffix, and only that line", () => {
    expect(
      lines({ state: "data", counts: TESTBED, secrets: SECRETS }, { whereByKind: { secrets: "in demo / dev" } })
    ).toEqual([
      "Vulnerabilities: Critical 3 · High 4 · Medium 4 · Low 1 · Info 21",
      "Exposed secrets: Critical 1 · High 1 in demo / dev",
    ]);
  });

  it("keeps the tooltip of one severity when its suffix adds the place", () => {
    expect(
      lines({ state: "data", counts: { ...NONE, High: 2 } }, { whereByKind: { vulnerabilities: "in demo / qa" } })
    ).toEqual(["Vulnerabilities: High 2 in demo / qa"]);
  });

  it("adds one extra line last, beyond the cap of the grammar's own lines", () => {
    const extra: readonly [TipLine] = [{ kind: "plain", text: "Not running: 2" }];

    expect(lines(FULL, { extraLines: extra })).toHaveLength(lines(FULL).length + 1);
    expect(lines(FULL, { extraLines: extra }).at(-1)).toBe("Not running: 2");
    expect(lines({ state: "data", counts: { ...NONE, High: 2 } }, { extraLines: extra })).toEqual(["Not running: 2"]);
  });

  it("has no line while loading, not even the extra one", () => {
    expect(lines({ state: "loading" }, { extraLines: [{ kind: "plain", text: "Not running: 2" }] })).toEqual([]);
  });

  it("refuses a second extra line", () => {
    const two = [
      { kind: "plain", text: "One" },
      { kind: "plain", text: "Two" },
    ] as const;

    // @ts-expect-error: extraLines holds one line at most.
    expect(lines(FULL, { extraLines: two })).not.toContain("Two");
  });
});

describe("statusVisibleText", () => {
  it("is what the chips print, in order, digits plain", () => {
    expect(statusVisibleText({ state: "data", counts: { ...NONE, High: 2 }, secretsTotal: 1 }, null)).toBe(
      "High 2, 1 secret"
    );
    expect(statusVisibleText({ state: "data", counts: { ...NONE, Critical: 1284 }, secrets: SECRETS }, null)).toBe(
      "Critical 1284, 2 secrets"
    );
    expect(
      statusVisibleText({ state: "data", counts: NONE, secrets: { ...NONE, High: 500 }, secretsTruncated: true }, null)
    ).toBe("500+ secrets");
    expect(statusVisibleText({ state: "data", counts: NONE }, null)).toBe("Clean");
    expect(statusVisibleText({ state: "data", counts: null }, null)).toBe("No scan data");
  });

  it("adds the date a Clean status prints", () => {
    expect(statusVisibleText({ state: "clean", lastUpload: UPLOAD }, DATE)).toBe(`Clean, ${DATE}`);
    expect(statusVisibleText({ state: "clean", lastUpload: UPLOAD }, null)).toBe("Clean");
  });
});

describe("normalizeStatus", () => {
  it("tells a data status with no vulnerability report and no exposed secret as No scan data", () => {
    expect(normalizeStatus({ state: "data", counts: null, secrets: null })).toEqual({ state: "noScanData" });
    expect(normalizeStatus({ state: "data", counts: null, secretsTotal: 0 })).toEqual({ state: "noScanData" });
  });

  it("tells a data status with nothing active as Clean, with its upload", () => {
    expect(normalizeStatus({ state: "data", counts: NONE, secrets: NONE, lastUpload: UPLOAD })).toEqual({
      state: "clean",
      lastUpload: UPLOAD,
    });
  });

  it("keeps a status with an active finding or an exposed secret, and every other state", () => {
    const kept: SecurityStatusValue[] = [
      { state: "data", counts: { ...NONE, Low: 1 } },
      { state: "data", counts: null, secretsTotal: 1 },
      { state: "data", counts: NONE, secrets: SECRETS },
      { state: "notRunning" },
      { state: "clean", lastUpload: null },
    ];

    for (const value of kept) expect(normalizeStatus(value)).toBe(value);
  });
});
