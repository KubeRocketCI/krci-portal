import type { RuntimeContainer, RuntimeEnvironment, SeverityCounts } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { severityCounts as counts } from "../../shared/__fixtures__/severityCounts";
import { projectRuntimeStatus, runtimeCaption } from "./projectRuntime";

function running(
  container: string,
  vulnerabilities: Partial<SeverityCounts> | null,
  secrets: Partial<SeverityCounts> | null = null
): RuntimeContainer {
  const secretCounts = secrets && counts(secrets);
  return {
    state: "running",
    workload: `deployment.${container}`,
    container,
    image: null,
    ownImage: true,
    productUrl: "https://defectdojo.example.test/asset/1",
    version: "1.0.0",
    date: "2026-12-09T10:00:00Z",
    vulnerabilities: vulnerabilities && {
      counts: counts(vulnerabilities),
      triaged: 0,
      testUrl: "https://dd.test/test/1",
    },
    secrets: secretCounts && {
      counts: secretCounts,
      active: Object.values(secretCounts).reduce((sum, count) => sum + count, 0),
      triaged: 0,
      testUrl: "https://dd.test/test/2",
    },
  };
}

const stopped = (container: string): RuntimeContainer => ({
  state: "notRunning",
  workload: `deployment.${container}`,
  container,
  image: null,
  ownImage: false,
  productUrl: "https://defectdojo.example.test/asset/1",
});

const environment = (stage: string, containers: RuntimeContainer[]): RuntimeEnvironment => ({
  cdPipeline: "demo",
  stage,
  clusterName: "in-cluster",
  namespace: `demo-${stage}`,
  containers,
});

describe("runtimeCaption", () => {
  it.each([0, 1, 2])(
    "says every Environment when no Environment leads the verdict, %i running",
    (runningEnvironments) => {
      expect(runtimeCaption({ runningEnvironments, environment: null, containersWithFindings: 0 })).toBe(
        "every Environment"
      );
    }
  );

  it("names the one Environment where the project runs, and how many of its containers have findings", () => {
    const one = { runningEnvironments: 1, environment: "demo / dev" };

    expect(runtimeCaption({ ...one, containersWithFindings: 1 })).toBe("containers in demo / dev");
    expect(runtimeCaption({ ...one, containersWithFindings: 2 })).toBe("most severe of 2 containers in demo / dev");
  });

  it("counts the Environments where the project runs, and names none, when it runs in several", () => {
    expect(runtimeCaption({ runningEnvironments: 3, environment: "demo / dev", containersWithFindings: 2 })).toBe(
      "most severe of 3 Environments"
    );
  });
});

describe("projectRuntimeStatus", () => {
  it("reads one Environment: its containers, no line about Environments, no place in the counts lines", () => {
    const status = projectRuntimeStatus([environment("dev", [running("app", { High: 2 }, { Critical: 1 })])]);

    expect(status.covers).toBe("containers in demo / dev");
    expect(status.value).toMatchObject({
      state: "data",
      counts: counts({ High: 2 }),
      secrets: counts({ Critical: 1 }),
    });
    expect(status.extraLines).toBeUndefined();
    expect(status.whereByKind).toBeUndefined();
    expect(status.environment).toEqual({ cdPipeline: "demo", stage: "dev" });
  });

  it("names the most severe container of one Environment among several with findings", () => {
    const status = projectRuntimeStatus([
      environment("dev", [running("app", { High: 1 }), running("sidecar", { Critical: 1 }), running("clean", {})]),
    ]);

    expect(status.covers).toBe("most severe of 2 containers in demo / dev");
    expect(status.value).toMatchObject({ state: "data", counts: counts({ Critical: 1 }) });
  });

  it("takes the figures of the most severe Environment across several, never their sum, and names every Environment in the last line", () => {
    const status = projectRuntimeStatus([
      environment("dev", [running("app", { High: 2 })]),
      environment("qa", []),
      environment("prod", [running("app", { Critical: 1, High: 1 })]),
    ]);

    expect(status.covers).toBe("most severe of 2 Environments");
    expect(status.value).toMatchObject({ state: "data", counts: counts({ Critical: 1, High: 1 }) });
    expect(status.extraLines).toEqual([
      { kind: "plain", text: "In demo / prod, the most severe of demo / dev, demo / prod" },
    ]);
    expect(status.whereByKind).toBeUndefined();
  });

  it("ends the line of the less severe part with its own Environment when the two parts sit in different ones", () => {
    const status = projectRuntimeStatus([
      environment("dev", [running("app", { High: 2 }, { Critical: 1 })]),
      environment("prod", [running("app", { High: 2, Medium: 1 })]),
    ]);

    expect(status.value).toMatchObject({ counts: counts({ High: 2, Medium: 1 }), secrets: counts({ Critical: 1 }) });
    expect(status.whereByKind).toEqual({ vulnerabilities: "in demo / prod" });
    expect(status.extraLines).toEqual([
      { kind: "plain", text: "In demo / dev, the most severe of demo / dev, demo / prod" },
    ]);
    expect(status.environment).toEqual({ cdPipeline: "demo", stage: "dev" });
  });

  it("counts no stopped container and no Environment without one that runs", () => {
    const status = projectRuntimeStatus([
      environment("dev", [running("app", { Low: 1 }), stopped("worker")]),
      environment("qa", [stopped("app")]),
    ]);

    expect(status.covers).toBe("containers in demo / dev");
    expect(status.extraLines).toBeUndefined();
  });

  it.each([
    ["clean", [environment("dev", [running("app", {})])], "clean"],
    ["not running", [environment("dev", [stopped("app")])], "notRunning"],
    ["without a scan", [environment("dev", [])], "noScanData"],
    ["without an Environment", [], "noScanData"],
  ])("reads every Environment when the level is %s", (_, environments, state) => {
    const status = projectRuntimeStatus(environments);

    expect(status.value.state).toBe(state);
    expect(status.covers).toBe("every Environment");
    expect(status.extraLines).toBeUndefined();
    expect(status.environment).toBeUndefined();
  });
});
