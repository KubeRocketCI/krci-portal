import { NO_FINDING_COUNTS, type RuntimeContainer, type RuntimeEnvironment } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { runningContainer, runtimeTableRowName, runtimeTableRows } from "./rows";

const base = {
  workload: "deployment.app",
  image: "registry.example.test/app",
  ownImage: true,
  productUrl: "https://dd.test/1",
};

const running: RuntimeContainer = {
  ...base,
  container: "app",
  state: "running",
  version: "1.0.0",
  date: "2026-12-01T13:02:03Z",
  vulnerabilities: { counts: NO_FINDING_COUNTS, triaged: 0, testUrl: "https://dd.test/test/1" },
  secrets: null,
};

const stopped: RuntimeContainer = { ...base, container: "sidecar", state: "notRunning" };

function environment(stage: string, containers: RuntimeContainer[]): RuntimeEnvironment {
  return { cdPipeline: "demo", stage, clusterName: "in-cluster", namespace: `demo-${stage}`, containers };
}

describe("runtimeTableRows", () => {
  it("gives every container of every Environment a row, and an Environment without one a single row", () => {
    const dev = environment("dev", [running, stopped]);
    const qa = environment("qa", []);

    const rows = runtimeTableRows([dev, qa]);

    expect(rows.map(({ kind, environment: { stage } }) => [kind, stage])).toEqual([
      ["container", "dev"],
      ["container", "dev"],
      ["noScanData", "qa"],
    ]);
    expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
  });
});

describe("runningContainer", () => {
  it("gives the container of a row where it runs, and nothing for a stopped one or an Environment without one", () => {
    const [runningRow, stoppedRow, emptyRow] = runtimeTableRows([
      environment("dev", [running, stopped]),
      environment("qa", []),
    ]);

    expect(runningContainer(runningRow)).toBe(running);
    expect(runningContainer(stoppedRow)).toBeNull();
    expect(runningContainer(emptyRow)).toBeNull();
  });
});

describe("runtimeTableRowName", () => {
  it("names a container row by the container and its Environment, and an empty Environment by itself", () => {
    const [containerRow, emptyRow] = runtimeTableRows([environment("dev", [running]), environment("qa", [])]);

    expect(runtimeTableRowName(containerRow)).toBe("app in demo / dev");
    expect(runtimeTableRowName(emptyRow)).toBe("demo / qa");
  });
});
