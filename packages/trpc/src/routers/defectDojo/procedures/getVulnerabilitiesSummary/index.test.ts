import {
  NO_FINDING_COUNTS,
  TRIAGED_RUNTIME_SCAN_LIMIT,
  type FindingsSummary,
  type FindingsSummaryPart,
  type VulnerabilitiesInput,
  type VulnerabilitiesSummaryInput,
} from "@my-project/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockedContext } from "../../../../__mocks__/context.js";
import { K8sClient } from "../../../../clients/k8s/index.js";
import { COUNT_OFFSET, type DefectDojoFinding } from "../../../../clients/defectDojo/index.js";
import { createCaller } from "../../../index.js";
import {
  DEMO_IMAGE,
  DEMO_NAMESPACE,
  DEMO_PLATFORM,
  GITLEAKS,
  GRYPE,
  SEMGREP,
  RUNTIME_SCAN_TYPE,
  TRIVY,
  codebaseTags,
  countsOf,
  createFakeDefectDojo,
  findingOf,
  givenCluster,
  makeImageTest,
  makeRuntimeTest,
  makeTest,
  makeTriagedFinding,
  type FakeDefectDojo,
  type FakeDefectDojoOptions,
  type RuntimeTestOverrides,
} from "../../__fixtures__/testDoubles.js";

const doubles = vi.hoisted(() => ({ defectDojo: null as FakeDefectDojo | null }));

vi.mock("../../../../clients/defectDojo/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../clients/defectDojo/index.js")>()),
  createDefectDojoClient: () => doubles.defectDojo,
}));

vi.mock("../../../../clients/k8s/index.js", () => ({ K8sClient: vi.fn() }));

const runtime = (id: number, overrides: Omit<RuntimeTestOverrides, "id"> = {}) => makeRuntimeTest({ id, ...overrides });

/**
 * Runtime tests: the Environments `dev` (cluster in-cluster) and `prod` (remote-cluster), a closed test (empty build id)
 * of `dev`, a cluster without a Stage, and an exposed secret report that no vulnerability list reads.
 */
const RUNTIME_TESTS = [
  runtime(1, { namespace: "demo-dev" }),
  runtime(3, { cluster: "remote-cluster", namespace: "demo-prod" }),
  runtime(5, { namespace: "demo-dev", workload: "deployment.worker", buildId: "" }),
  runtime(6, { cluster: "edge", namespace: "ingress" }),
  runtime(2, { namespace: "demo-dev", reportKind: "exposedsecretreport" }),
];

/** CI tests of the tenant: two image scans of demo-app, Semgrep and Gitleaks of demo-app, Semgrep of another codebase. */
const CI_TESTS = [
  makeImageTest({ id: 10, scanType: TRIVY, image: DEMO_IMAGE, updated: "2026-11-23T10:00:00Z" }),
  makeImageTest({ id: 11, scanType: GRYPE, image: DEMO_IMAGE, updated: "2026-11-22T08:00:00Z" }),
  makeTest({ id: 12, scanType: SEMGREP }),
  makeTest({ id: 13, scanType: GITLEAKS }),
  makeTest({ id: 14, scanType: SEMGREP, tags: codebaseTags("other-app") }),
];

const FINDINGS: Record<number, DefectDojoFinding[]> = {
  1: [
    findingOf(1101, 1, "Critical"),
    findingOf(1102, 1, "High"),
    findingOf(1103, 1, "High"),
    findingOf(1104, 1, "Low"),
    makeTriagedFinding({ id: 1105, testId: 1, severity: "High", falsePositive: true }),
  ],
  2: [findingOf(1201, 2, "High")],
  3: [findingOf(1301, 3, "High"), findingOf(1302, 3, "Medium")],
  5: [findingOf(1501, 5, "High"), makeTriagedFinding({ id: 1502, testId: 5, severity: "Medium", falsePositive: true })],
  6: [findingOf(1601, 6, "Low")],
  10: [findingOf(2001, 10, "Critical"), makeTriagedFinding({ id: 2002, testId: 10, severity: "High" })],
  11: [findingOf(2101, 11, "High"), findingOf(2102, 11, "Info")],
  12: [findingOf(2201, 12, "Medium"), findingOf(2202, 12, "Medium")],
  13: [findingOf(2301, 13, "High")],
  14: [findingOf(2401, 14, "Low")],
};

function givenDefectDojo(options: FakeDefectDojoOptions = {}): FakeDefectDojo {
  doubles.defectDojo = createFakeDefectDojo({ tests: [...RUNTIME_TESTS, ...CI_TESTS], findings: FINDINGS, ...options });
  return doubles.defectDojo;
}

describe("defectDojo.getVulnerabilitiesSummary", () => {
  let mockContext: ReturnType<typeof createMockedContext>;

  async function getSummary(input: Partial<VulnerabilitiesSummaryInput> = {}): Promise<FindingsSummary> {
    return createCaller(mockContext).defectDojo.getVulnerabilitiesSummary({
      level: "runtime",
      namespace: DEMO_NAMESPACE,
      ...input,
    } as VulnerabilitiesSummaryInput);
  }

  async function getParts(input: Partial<VulnerabilitiesSummaryInput> = {}): Promise<FindingsSummaryPart[]> {
    const result = await getSummary(input);
    if (result.state !== "data") {
      throw new Error(`Expected data, got ${result.state}`);
    }
    return result.parts;
  }

  beforeEach(() => {
    mockContext = createMockedContext();
    vi.stubEnv("DEFECTDOJO_URL", "http://defectdojo.example.test");
    vi.stubEnv("DEFECTDOJO_TOKEN", "service-token");
    givenCluster(DEMO_PLATFORM);
    givenDefectDojo();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    doubles.defectDojo = null;
  });

  describe("the Runtime scope", () => {
    it("holds one part: the active findings of the clusters of the installation's Stages, by severity", async () => {
      const parts = await getParts();

      expect(parts).toEqual([
        {
          scanType: RUNTIME_SCAN_TYPE,
          state: "data",
          counts: countsOf({ Critical: 1, High: 4, Medium: 1, Low: 1 }),
          total: 7,
          lastUpload: null,
          truncated: false,
        },
      ]);
    });

    it("counts the clusters it is asked for", async () => {
      const [part] = await getParts({ clusters: ["edge"] });

      expect(part?.counts).toEqual(countsOf({ Low: 1 }));
    });

    it("counts one namespace of the clusters", async () => {
      const [part] = await getParts({ workloadNamespace: "demo-prod" });

      expect(part?.counts).toEqual(countsOf({ High: 1, Medium: 1 }));
    });

    it("leaves the exposed secret reports out", async () => {
      const [part] = await getParts({ clusters: ["in-cluster", "remote-cluster"] });

      expect(part?.total).toBe(7);
    });

    it("counts what the list of the same scope lists: the total is the list's total", async () => {
      const caller = createCaller(mockContext).defectDojo;
      const list = await caller.getVulnerabilities({ level: "runtime", namespace: DEMO_NAMESPACE });
      const [part] = await getParts();

      expect(list.state === "data" && list.total).toBe(part?.total);
    });
  });

  describe("a triaged state at Runtime", () => {
    it("counts the rows of open tests: the false positives of a closed test are not counted", async () => {
      const [part] = await getParts({ state: "falsePositive" });

      expect(part).toMatchObject({ state: "data", counts: countsOf({ High: 1 }), total: 1, truncated: false });
    });

    it(`stops at the ${TRIAGED_RUNTIME_SCAN_LIMIT} most severe findings and says so`, async () => {
      givenDefectDojo({
        findings: {
          1: [
            ...Array.from({ length: 150 }, (_, index) =>
              makeTriagedFinding({ id: 10_000 + index, testId: 1, severity: "Critical", falsePositive: true })
            ),
            ...Array.from({ length: 550 }, (_, index) =>
              makeTriagedFinding({ id: 20_000 + index, testId: 1, severity: "Low", falsePositive: true })
            ),
          ],
        },
      });

      const [part] = await getParts({ state: "falsePositive" });

      expect(part).toMatchObject({
        state: "data",
        counts: countsOf({ Critical: 150, Low: 350 }),
        total: TRIAGED_RUNTIME_SCAN_LIMIT,
        truncated: true,
      });
    });

    it("totals the open rows it read, not the limit, when the most severe findings include a closed test's", async () => {
      givenDefectDojo({
        findings: {
          5: Array.from({ length: 60 }, (_, index) =>
            makeTriagedFinding({ id: 30_000 + index, testId: 5, severity: "Critical", falsePositive: true })
          ),
          1: Array.from({ length: 600 }, (_, index) =>
            makeTriagedFinding({ id: 40_000 + index, testId: 1, severity: "Low", falsePositive: true })
          ),
        },
      });

      const [part] = await getParts({ state: "falsePositive" });

      expect(part).toMatchObject({ counts: countsOf({ Low: 440 }), total: 440, truncated: true });
    });
  });

  describe("the Image scope", () => {
    it("holds one part for each scan, Trivy Scan first, never added to each other", async () => {
      const parts = await getParts({ level: "image" });

      expect(parts.map((part) => [part.scanType, part.state, part.total])).toEqual([
        [TRIVY, "data", 1],
        [GRYPE, "data", 2],
      ]);
      expect(parts.map((part) => part.counts)).toEqual([countsOf({ Critical: 1 }), countsOf({ High: 1, Info: 1 })]);
    });

    it("keeps a part for a scan that has no test, next to the scan that has", async () => {
      givenDefectDojo({ tests: [...RUNTIME_TESTS, ...CI_TESTS.filter((test) => test.scanType !== GRYPE)] });

      const parts = await getParts({ level: "image" });

      expect(parts.map((part) => [part.scanType, part.state])).toEqual([
        [TRIVY, "data"],
        [GRYPE, "noScanData"],
      ]);
    });

    it("has no scan data for a codebase that has no image scan", async () => {
      const parts = await getParts({ level: "image", codebase: "other-app" });

      expect(parts.map((part) => part.state)).toEqual(["noScanData", "noScanData"]);
    });

    it("counts the fixed findings under Mitigated", async () => {
      const parts = await getParts({ level: "image", state: "mitigated" });

      expect(parts[0]).toMatchObject({ scanType: TRIVY, state: "data", counts: countsOf({ High: 1 }), total: 1 });
    });
  });

  describe("the Code scope", () => {
    it("holds the Semgrep part only: the Gitleaks secrets are the Exposed Secrets list's", async () => {
      const parts = await getParts({ level: "code" });

      expect(parts).toHaveLength(1);
      expect(parts[0]).toMatchObject({ scanType: SEMGREP, state: "data", counts: countsOf({ Medium: 2, Low: 1 }) });
    });
  });

  describe("a part without a finding", () => {
    it("is clean, with the date of the newest open test, when a test is open", async () => {
      givenDefectDojo({ findings: { ...FINDINGS, 10: [] } });

      const parts = await getParts({ level: "image" });

      expect(parts[0]).toEqual({
        scanType: TRIVY,
        state: "clean",
        counts: NO_FINDING_COUNTS,
        total: 0,
        lastUpload: "2026-11-23T10:00:00Z",
        truncated: false,
      });
      expect(parts[1]?.lastUpload).toBeNull();
    });

    it("is clean under a triaged state too: the scope has an open test, only no finding of the state", async () => {
      const parts = await getParts({ level: "image", state: "falsePositive" });

      expect(parts[0]).toMatchObject({ state: "clean", lastUpload: "2026-11-23T10:00:00Z" });
    });

    it("is not running at Runtime when every test of the scope is closed", async () => {
      givenDefectDojo({ tests: [runtime(5, { buildId: "" })], findings: {} });

      const [part] = await getParts();

      expect(part).toEqual({
        scanType: RUNTIME_SCAN_TYPE,
        state: "notRunning",
        counts: NO_FINDING_COUNTS,
        total: 0,
        lastUpload: null,
        truncated: false,
      });
    });

    it("is clean at Runtime when one test is open and another is closed", async () => {
      givenDefectDojo({ tests: [runtime(1), runtime(5, { buildId: "" })], findings: {} });

      const [part] = await getParts();

      expect(part).toMatchObject({ state: "clean", lastUpload: runtime(1).updated });
    });

    it("has no scan data when the scope has no test", async () => {
      const [part] = await getParts({ clusters: ["nowhere"] });

      expect(part).toMatchObject({ scanType: RUNTIME_SCAN_TYPE, state: "noScanData", total: 0, lastUpload: null });
    });
  });

  describe("what the summary asks DefectDojo", () => {
    it("reads the five severities of a part as counts of one row far past the end, and no test", async () => {
      const defectDojo = givenDefectDojo();
      const listFindings = vi.spyOn(defectDojo, "listFindings");
      const newestOpenTest = vi.spyOn(defectDojo, "newestOpenTest");

      await getParts();

      expect(listFindings).toHaveBeenCalledTimes(5);
      for (const [query] of listFindings.mock.calls) {
        expect(query).toMatchObject({ limit: 1, offset: COUNT_OFFSET, state: "active" });
        expect(query.severities).toHaveLength(1);
        expect(query.withTests).toBeFalsy();
      }
      expect(listFindings.mock.calls.flatMap(([query]) => query.severities)).toEqual([
        "Critical",
        "High",
        "Medium",
        "Low",
        "Info",
      ]);
      expect(newestOpenTest).not.toHaveBeenCalled();
    });

    it("reads one open test more for a part whose five counts are zero", async () => {
      const defectDojo = givenDefectDojo({ tests: [runtime(1)], findings: {} });
      const listFindings = vi.spyOn(defectDojo, "listFindings");
      const newestOpenTest = vi.spyOn(defectDojo, "newestOpenTest");

      await getParts();

      expect(listFindings).toHaveBeenCalledTimes(5);
      expect(newestOpenTest).toHaveBeenCalledTimes(1);
    });

    it("reads ten counts at Image with both scans, and one test for each scan without a finding", async () => {
      const defectDojo = givenDefectDojo({ findings: { ...FINDINGS, 10: [] } });
      const listFindings = vi.spyOn(defectDojo, "listFindings");
      const newestOpenTest = vi.spyOn(defectDojo, "newestOpenTest");

      await getParts({ level: "image" });

      expect(listFindings).toHaveBeenCalledTimes(10);
      expect(newestOpenTest).toHaveBeenCalledTimes(1);
    });

    it("reads the most severe findings once under a triaged state, with their tests, and counts none", async () => {
      const defectDojo = givenDefectDojo();
      const listFindings = vi.spyOn(defectDojo, "listFindings");

      await getParts({ state: "falsePositive" });

      expect(listFindings).toHaveBeenCalledTimes(1);
      expect(listFindings.mock.calls[0]?.[0]).toMatchObject({ withTests: true, state: "falsePositive" });
      expect(listFindings.mock.calls[0]?.[0].offset).not.toBe(COUNT_OFFSET);
    });
  });

  describe("the input", () => {
    it.each([
      ["a severity", { severity: "High" }],
      ["a search text", { search: "CVE-2026-0001" }],
      ["a scanner", { level: "image", scanner: TRIVY }],
      ["a page", { page: 1 }],
      ["a tag from the browser", { tags: ["k8s-cluster:in-cluster"] }],
    ])("refuses %s: the summary counts the scope", async (_, extra) => {
      await expect(getSummary(extra as Partial<VulnerabilitiesInput>)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("refuses the Mitigated state at Runtime: every finding of a closed test is mitigated", async () => {
      await expect(getSummary({ state: "mitigated" } as Partial<VulnerabilitiesSummaryInput>)).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
    });
  });

  describe("the states", () => {
    it.each([
      ["URL", "DEFECTDOJO_URL"],
      ["token", "DEFECTDOJO_TOKEN"],
    ])("says DefectDojo is not configured without the %s, and reads nothing from the cluster", async (_, variable) => {
      vi.stubEnv(variable, "");
      vi.mocked(K8sClient).mockClear();

      await expect(getSummary()).resolves.toEqual({ state: "notConfigured" });
      expect(K8sClient).not.toHaveBeenCalled();
    });

    it.each(["unreachable", "notConfigured"] as const)("says DefectDojo is %s when the client does", async (outage) => {
      givenDefectDojo({ outage });

      await expect(getSummary()).resolves.toEqual({ state: outage });
    });

    it("says DefectDojo is unreachable when only the read of the newest test fails", async () => {
      givenDefectDojo({ tests: [runtime(1)], findings: {}, outage: "unreachable", outageOn: ["newestOpenTest"] });

      await expect(getSummary()).resolves.toEqual({ state: "unreachable" });
    });
  });
});
