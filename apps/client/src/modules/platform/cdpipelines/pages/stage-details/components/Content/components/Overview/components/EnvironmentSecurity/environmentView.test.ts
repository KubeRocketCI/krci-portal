import { environmentSummarySchema, type EnvironmentSummary, type EnvironmentSummaryData } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import testbed from "@/modules/platform/cdpipelines/pages/stage-details/__fixtures__/testbed.json";
import { containersWithoutApplication, describeEnvironment } from "./environmentView";

const recorded = (stage: keyof typeof testbed.stages) => environmentSummarySchema.parse(testbed.stages[stage].output);

function dataOf(stage: keyof typeof testbed.stages): EnvironmentSummaryData {
  const summary = recorded(stage);
  if (summary.state !== "data") throw new Error(`The recording of ${stage} has no data`);
  return summary;
}

const answer = (data?: EnvironmentSummary, message?: string) => ({
  data,
  error: message === undefined ? null : { message },
});

const containers = (scanned: number, withoutCodebase: number | null) => ({ scanned, withoutCodebase, notRunning: 0 });

describe("containersWithoutApplication", () => {
  it("says how many containers belong to no Application", () => {
    expect(containersWithoutApplication(containers(5, 4))).toBe("4 of 5 containers belong to no Application.");
  });

  it("reads 'belongs' for one", () => {
    expect(containersWithoutApplication(containers(3, 1))).toBe("1 of 3 containers belongs to no Application.");
    expect(containersWithoutApplication(containers(1, 1))).toBe("1 of 1 container belongs to no Application.");
  });

  it("says nothing when every container belongs to one, or the Applications cannot be read", () => {
    expect(containersWithoutApplication(containers(5, 0))).toBeNull();
    expect(containersWithoutApplication(containers(5, null))).toBeNull();
  });
});

describe("describeEnvironment", () => {
  it("is loading until the answer or a failure comes", () => {
    expect(describeEnvironment(answer())).toEqual({
      summary: null,
      status: { state: "loading" },
      sentence: null,
    });
  });

  it("puts the server message beside the chip of a failed request", () => {
    expect(describeEnvironment(answer(undefined, "403 Forbidden"))).toEqual({
      summary: null,
      status: { state: "loadFailed", message: "403 Forbidden" },
      sentence: "403 Forbidden",
    });
  });

  it.each([
    ["notConfigured", "DefectDojo is not connected."],
    ["unreachable", "DefectDojo is unreachable."],
  ] as const)("says %s beside its chip", (state, sentence) => {
    expect(describeEnvironment(answer({ state }))).toEqual({ summary: null, status: { state }, sentence });
  });

  it("leaves the sentence of No scan data to the tooltip of its chip", () => {
    expect(describeEnvironment(answer(recorded("demo/nightly")))).toEqual({
      summary: null,
      status: { state: "noScanData" },
      sentence: null,
    });
  });

  it("says beside the chip that nothing runs, and keeps the answer for the DefectDojo link", () => {
    const stopped = recorded("demo/stopped");

    expect(describeEnvironment(answer(stopped))).toEqual({
      summary: stopped,
      status: { state: "notRunning" },
      sentence: "No container is running. Findings of stopped containers are not counted.",
    });
  });

  it("shows a clean namespace with its upload date and no sentence", () => {
    const dev = dataOf("demo/dev");
    const clean = environmentSummarySchema.parse({
      ...dev,
      runtime: { state: "clean", url: dev.runtime.url, lastUpload: "2026-12-01T10:00:00Z", secretsScanned: true },
    });

    expect(describeEnvironment(answer(clean))).toEqual({
      summary: clean,
      status: { state: "clean", lastUpload: "2026-12-01T10:00:00Z" },
      sentence: null,
    });
  });

  it("has no chip in the data state, where the figures speak, only the sentence on containers of no Application", () => {
    const dev = recorded("demo/dev");

    expect(describeEnvironment(answer(dev))).toEqual({
      summary: dev,
      status: null,
      sentence: "4 of 5 containers belong to no Application.",
    });
  });

  it("has no sentence in the data state when every container belongs to an Application", () => {
    expect(describeEnvironment(answer(recorded("demo/prod")))).toMatchObject({ status: null, sentence: null });
  });
});
