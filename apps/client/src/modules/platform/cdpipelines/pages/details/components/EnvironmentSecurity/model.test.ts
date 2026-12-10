import { NO_FINDING_COUNTS as NONE } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import {
  ASSET_URL,
  LAST_UPLOAD,
  cleanRuntime,
  dataRuntime,
} from "@/modules/platform/cdpipelines/pages/details/__fixtures__/runtimes";
import { formatUploadDate } from "@/modules/platform/security/components/defectdojo/utils";
import {
  TESTBED_COUNTS,
  TESTBED_SECRETS,
  severityCounts,
} from "@/modules/platform/security/components/shared/__fixtures__/severityCounts";
import { blockName, blockOf, runtimeValue } from "./model";

/** The date as the host prints it: "Dec 1, 2026" in en-US. */
const DATE = formatUploadDate(LAST_UPLOAD);
/** What the figures of a card count, the end of every name. */
const SCOPE = "Runtime · all containers of this Environment";

const data = (counts: typeof NONE, secrets: typeof NONE | null, secretsTruncated = false) =>
  ({ state: "data", counts, secrets, secretsTruncated, lastUpload: LAST_UPLOAD }) as const;

describe("runtimeValue", () => {
  it("reads the states without figures as their status", () => {
    expect(runtimeValue({ state: "noScanData" })).toEqual({ state: "noScanData" });
    expect(runtimeValue({ state: "notRunning", url: ASSET_URL })).toEqual({ state: "notRunning" });
    expect(runtimeValue(cleanRuntime())).toEqual({
      state: "clean",
      lastUpload: LAST_UPLOAD,
    });
  });

  it("reads the five counts, the exposed secrets apart, the cut list and the last upload", () => {
    expect(runtimeValue(dataRuntime(TESTBED_COUNTS, TESTBED_SECRETS, true))).toEqual({
      state: "data",
      counts: TESTBED_COUNTS,
      secrets: TESTBED_SECRETS,
      secretsTruncated: true,
      lastUpload: LAST_UPLOAD,
    });
  });

  it("gives no secrets, not zero, where the namespace has no exposed-secrets scan", () => {
    expect(runtimeValue(dataRuntime(TESTBED_COUNTS, null))).toMatchObject({ state: "data", secrets: null });
  });

  it("reads a Stage that the answer lacks as No scan data", () => {
    expect(runtimeValue(undefined)).toEqual({ state: "noScanData" });
  });
});

describe("blockOf: the zero rule", () => {
  it("draws the bar and prints Critical, High and the key where Critical or High is above 0", () => {
    expect(blockOf(data(TESTBED_COUNTS, TESTBED_SECRETS))).toMatchObject({
      kind: "figures",
      bar: TESTBED_COUNTS,
      counts: { Critical: 3, High: 4 },
      secrets: { count: 2 },
    });
  });

  it("draws the bar of the lower levels and prints C 0 and H 0 where Critical and High are 0", () => {
    const lower = severityCounts({ Medium: 6, Low: 3, Info: 12 });

    expect(blockOf(data(lower, NONE))).toMatchObject({
      kind: "figures",
      bar: lower,
      counts: { Critical: 0, High: 0 },
      secrets: { count: 0 },
    });
  });

  it("draws no bar where the Environment has only exposed secrets, and still prints C 0, H 0 and the key", () => {
    expect(blockOf(data(NONE, severityCounts({ High: 2, Medium: 1 })))).toMatchObject({
      kind: "figures",
      bar: null,
      counts: { Critical: 0, High: 0 },
      secrets: { count: 3 },
    });
  });

  it("prints Clean and the date of its last upload, and no figure", () => {
    expect(blockOf({ state: "clean", lastUpload: LAST_UPLOAD })).toEqual({
      kind: "state",
      status: { state: "clean", lastUpload: LAST_UPLOAD },
      date: DATE,
    });
  });

  it.each(["noScanData", "notRunning"] as const)("prints %s as its chip, with no figure and no date", (state) => {
    expect(blockOf({ state })).toEqual({ kind: "state", status: { state }, date: null });
  });
});

describe("blockName", () => {
  const nameOf = (stage: string, status: Parameters<typeof blockOf>[0]) => blockName(blockOf(status), stage);
  it("starts with the printed figures, then names all five counts and the secrets, then the scope", () => {
    expect(nameOf("dev", data(TESTBED_COUNTS, TESTBED_SECRETS))).toBe(
      `C 3 H 4 2, Critical 3, High 4, Medium 4, Low 1, Info 21, Exposed secrets: 2, dev: ${SCOPE}`
    );
  });

  it("names the zeros too, in plain digits", () => {
    expect(nameOf("staging", data(severityCounts({ Medium: 1388, Info: 4 }), NONE))).toBe(
      `C 0 H 0 0, Critical 0, High 0, Medium 1388, Low 0, Info 4, Exposed secrets: 0, staging: ${SCOPE}`
    );
  });

  it("carries the plus of a cut list and the dash of a missing scan, as the card prints them", () => {
    const counts = severityCounts({ Critical: 1284, High: 1402 });

    expect(nameOf("prod", data(counts, severityCounts({ High: 60, Medium: 52 }), true))).toBe(
      `C 1284 H 1402 112+, Critical 1284, High 1402, Medium 0, Low 0, Info 0, Exposed secrets: 112+, prod: ${SCOPE}`
    );
    expect(nameOf("prod", data(counts, null))).toBe(
      `C 1284 H 1402 —, Critical 1284, High 1402, Medium 0, Low 0, Info 0, Exposed secrets: no scan data, prod: ${SCOPE}`
    );
  });

  it("names a state by the text of its chip, then the scope", () => {
    expect(nameOf("nightly", { state: "noScanData" })).toBe(`No scan data, nightly: ${SCOPE}`);
    expect(nameOf("stopped", { state: "notRunning" })).toBe(`Not running, stopped: ${SCOPE}`);
    expect(nameOf("qa", { state: "clean", lastUpload: LAST_UPLOAD })).toBe(`Clean, ${DATE}, qa: ${SCOPE}`);
    expect(nameOf("qa", { state: "clean", lastUpload: null })).toBe(`Clean, qa: ${SCOPE}`);
  });
});
