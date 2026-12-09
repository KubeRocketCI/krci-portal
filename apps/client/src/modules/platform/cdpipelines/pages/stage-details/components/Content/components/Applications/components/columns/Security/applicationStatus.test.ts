import {
  NO_FINDING_COUNTS,
  environmentSummarySchema,
  isRunningEnvironmentContainer,
  type EnvironmentApplication,
  type EnvironmentContainer,
  type EnvironmentSummary,
  type RunningEnvironmentContainer,
} from "@my-project/shared";
import { describe, expect, it } from "vitest";
import testbed from "@/modules/platform/cdpipelines/pages/stage-details/__fixtures__/testbed.json";
import { severityCounts as counts } from "@/modules/platform/security/components/shared/__fixtures__/severityCounts";
import { APPLICATIONS_UNREADABLE, describeApplication } from "./applicationStatus";

const OLDER = "2026-12-01T10:00:00Z";
const NEWER = "2026-12-02T10:00:00Z";

const answer = (data?: EnvironmentSummary) => ({ data, error: null });

const running = (
  container: string,
  found: Partial<Pick<RunningEnvironmentContainer, "vulnerabilities" | "secrets" | "date">> = {}
): RunningEnvironmentContainer => ({
  workload: `deployment.${container}`,
  container,
  image: null,
  state: "running",
  date: OLDER,
  vulnerabilities: null,
  secrets: null,
  ...found,
});

const stopped = (container: string): EnvironmentContainer => ({
  workload: `deployment.${container}`,
  container,
  image: null,
  state: "notRunning",
});

function summaryOf(applications: EnvironmentApplication[] | null): EnvironmentSummary {
  return environmentSummarySchema.parse({
    state: "data",
    place: { cluster: "in-cluster", namespace: "demo-dev" },
    runtime: {
      state: "data",
      url: "https://dd.example.test/asset/4",
      vulnerabilities: counts({ High: 1 }),
      secrets: NO_FINDING_COUNTS,
      secretsTruncated: false,
      secretsScanned: true,
      lastUpload: NEWER,
    },
    containers: { scanned: 1, withoutCodebase: applications === null ? null : 0, notRunning: 0 },
    applications,
  });
}

const applicationOf = (containers: EnvironmentContainer[]): EnvironmentApplication => ({
  codebase: "demo-app",
  state: "data",
  lastUpload: null,
  containers,
});

const describeDemoApp = (...containers: EnvironmentContainer[]) =>
  describeApplication(answer(summaryOf([applicationOf(containers)])), "demo-app");

describe("describeApplication", () => {
  it("takes the status of the whole Environment where it has no namespace product", () => {
    expect(describeApplication(answer({ state: "unreachable" }), "demo-app")).toEqual({ state: "unreachable" });
    expect(describeApplication({ data: undefined, error: { message: "403 Forbidden" } }, "demo-app")).toEqual({
      state: "loadFailed",
      message: "403 Forbidden",
    });
  });

  it("is failed to load, in words, when the Applications cannot be read", () => {
    expect(describeApplication(answer(summaryOf(null)), "demo-app")).toEqual({
      state: "loadFailed",
      message: APPLICATIONS_UNREADABLE,
    });
  });

  it("has no scan data for an Application the Environment has no container of", () => {
    expect(describeApplication(answer(summaryOf([applicationOf([running("api")])])), "other-app")).toEqual({
      state: "noScanData",
    });
  });

  it("takes each kind from the container with its most severe counts, never added", () => {
    const status = describeDemoApp(
      running("api", { vulnerabilities: counts({ High: 2, Medium: 1 }), secrets: counts({ Low: 1 }) }),
      running("proxy", { vulnerabilities: counts({ Medium: 9 }), secrets: counts({ Critical: 1 }), date: NEWER }),
      running("worker", { vulnerabilities: counts({ High: 1 }), secrets: counts({ Critical: 1 }) })
    );

    expect(status).toEqual({
      state: "data",
      counts: counts({ High: 2, Medium: 1 }),
      secrets: counts({ Critical: 1 }),
      lastUpload: NEWER,
    });
  });

  it("keeps the secrets of a container whose vulnerability report is missing", () => {
    expect(describeDemoApp(running("api", { secrets: counts({ High: 1 }) }))).toMatchObject({
      state: "data",
      counts: null,
      secrets: counts({ High: 1 }),
    });
  });

  it("tells a container with no exposed-secrets scan from one that has none to report", () => {
    expect(describeDemoApp(running("api", { vulnerabilities: counts({ Low: 1 }) }))).toMatchObject({
      state: "data",
      secrets: null,
    });
    expect(
      describeDemoApp(running("api", { vulnerabilities: counts({ Low: 1 }), secrets: NO_FINDING_COUNTS }))
    ).toMatchObject({ state: "data", secrets: NO_FINDING_COUNTS });
  });

  it("is clean, with the newest upload, when no running container has an active finding", () => {
    expect(
      describeDemoApp(
        running("api", { vulnerabilities: NO_FINDING_COUNTS, secrets: NO_FINDING_COUNTS }),
        running("proxy", { vulnerabilities: NO_FINDING_COUNTS, date: NEWER })
      )
    ).toEqual({ state: "clean", lastUpload: NEWER });
  });

  it("counts nothing of a container that no longer runs", () => {
    expect(describeDemoApp(running("api", { vulnerabilities: counts({ Low: 1 }) }), stopped("old"))).toMatchObject({
      state: "data",
      counts: counts({ Low: 1 }),
    });
  });

  it("is not running when every container is stopped", () => {
    expect(describeDemoApp(stopped("api"), stopped("worker"))).toEqual({ state: "notRunning" });
  });

  it("has no scan data when a running container has no report", () => {
    expect(describeDemoApp(running("api"))).toEqual({ state: "noScanData" });
  });

  it("describes test-go-app of the recorded demo / dev by its one running container", () => {
    const dev = environmentSummarySchema.parse(testbed.stages["demo/dev"].output);
    const [application] = dev.state === "data" ? (dev.applications ?? []) : [];
    const container = application?.containers.find(isRunningEnvironmentContainer);

    expect(container).toBeDefined();
    expect(describeApplication(answer(dev), application.codebase)).toEqual({
      state: "data",
      counts: container?.vulnerabilities,
      secrets: container?.secrets,
      lastUpload: container?.date,
    });
  });
});
