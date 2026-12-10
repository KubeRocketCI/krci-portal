import { totalOf, type PipelineEnvironments } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import {
  LAST_UPLOAD,
  cleanRuntime,
  dataRuntime,
} from "@/modules/platform/cdpipelines/pages/details/__fixtures__/runtimes";
import {
  TESTBED_COUNTS,
  TESTBED_SECRETS,
  severityCounts,
} from "@/modules/platform/security/components/shared/__fixtures__/severityCounts";
import { attentionByStage, environmentsSecurity } from "./useEnvironmentsSecurity";

/** shadow holds the largest vulnerability total of the answer. */
const SHADOW = severityCounts({ Critical: 9, High: 9, Medium: 9, Low: 9 });

const ANSWER: Extract<PipelineEnvironments, { state: "data" }> = {
  state: "data",
  environments: [
    { stage: "dev", runtime: dataRuntime(TESTBED_COUNTS, TESTBED_SECRETS) },
    { stage: "qa", runtime: cleanRuntime() },
    { stage: "staging", runtime: dataRuntime({ Medium: 6, Low: 2 }) },
    { stage: "shadow", runtime: dataRuntime(SHADOW) },
    { stage: "nightly", runtime: { state: "noScanData" } },
  ],
};

describe("environmentsSecurity", () => {
  it("draws every block as a skeleton while the answer is pending, with no line above the row and no cue", () => {
    const security = environmentsSecurity(undefined, null);

    expect(security).toMatchObject({ outage: null, scaleMax: 0 });
    expect(security.statusOf("dev")).toEqual({ state: "loading" });
    expect(security.attention.size).toBe(0);
  });

  it("is a state of the whole answer when DefectDojo is not connected or unreachable, with no cue", () => {
    expect(environmentsSecurity({ state: "notConfigured" }, null).outage).toEqual({ state: "notConfigured" });
    const unreachable = environmentsSecurity({ state: "unreachable" }, null);

    expect(unreachable.outage).toEqual({ state: "unreachable" });
    expect(unreachable.attention.size).toBe(0);
  });

  it("is Failed to load with the server's message when the request failed", () => {
    expect(environmentsSecurity(undefined, { message: "Kubernetes API request failed: 403 Forbidden" }).outage).toEqual(
      {
        state: "loadFailed",
        message: "Kubernetes API request failed: 403 Forbidden",
      }
    );
  });

  it("gives each Environment its status, and No scan data to a Stage that the answer lacks", () => {
    const security = environmentsSecurity(ANSWER, null);

    expect(security.outage).toBeNull();
    expect(security.statusOf("dev")).toMatchObject({ state: "data", counts: TESTBED_COUNTS });
    expect(security.statusOf("qa")).toEqual({ state: "clean", lastUpload: LAST_UPLOAD });
    expect(security.statusOf("nightly")).toEqual({ state: "noScanData" });
    expect(security.statusOf("created-after-the-answer")).toEqual({ state: "noScanData" });
  });

  it("takes the scale of the bars over every Environment of the answer, also one that the page's filter hides", () => {
    expect(environmentsSecurity(ANSWER, null).scaleMax).toBe(totalOf(SHADOW));
  });
});

describe("attentionByStage", () => {
  it("reads Critical and High of each Environment that holds either, and nothing of the others", () => {
    expect([...attentionByStage(ANSWER.environments)]).toEqual([
      ["dev", { Critical: 3, High: 4 }],
      ["shadow", { Critical: 9, High: 9 }],
    ]);
  });
});
