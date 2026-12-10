import {
  NO_FINDING_COUNTS,
  PLATFORM_LIST_DEFAULT_PAGE_SIZE,
  TRIAGED_RUNTIME_SCAN_LIMIT,
  type ExposedSecretsSummaryInput,
  type FindingsSummary,
  type FindingsSummaryPart,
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
  RUNTIME_SCAN_TYPE,
  SEMGREP,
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

const secrets = (id: number, overrides: Omit<RuntimeTestOverrides, "id"> = {}) =>
  makeRuntimeTest({ id, reportKind: "exposedsecretreport", ...overrides });

const GITLEAKS_UPLOAD = "2026-11-24T09:30:00Z";

/**
 * Runtime tests: the secrets of the Environments `dev` (cluster in-cluster) and `prod` (remote-cluster), a closed secrets
 * test of `dev` (empty build id), a cluster without a Stage, and a vulnerability report that no secrets list reads.
 */
const RUNTIME_TESTS = [
  secrets(1, { namespace: "demo-dev" }),
  secrets(3, { cluster: "remote-cluster", namespace: "demo-prod" }),
  secrets(5, { namespace: "demo-dev", workload: "deployment.worker", buildId: "" }),
  secrets(6, { cluster: "edge", namespace: "ingress" }),
  makeRuntimeTest({ id: 2, namespace: "demo-dev" }),
];

/** CI tests of the tenant: Gitleaks of demo-app and of other-app, and the scans that are no secrets scan. */
const CI_TESTS = [
  makeTest({ id: 13, scanType: GITLEAKS, updated: GITLEAKS_UPLOAD }),
  makeTest({ id: 14, scanType: GITLEAKS, tags: codebaseTags("other-app") }),
  makeTest({ id: 12, scanType: SEMGREP }),
  makeImageTest({ id: 10, scanType: TRIVY, image: DEMO_IMAGE }),
];

const FINDINGS: Record<number, DefectDojoFinding[]> = {
  1: [findingOf(1101, 1, "High"), makeTriagedFinding({ id: 1102, testId: 1, severity: "High", falsePositive: true })],
  2: [findingOf(1201, 2, "Critical")],
  3: [findingOf(1301, 3, "Medium")],
  5: [findingOf(1501, 5, "High"), makeTriagedFinding({ id: 1502, testId: 5, severity: "Medium", falsePositive: true })],
  6: [findingOf(1601, 6, "Low")],
  13: [findingOf(2301, 13, "High"), makeTriagedFinding({ id: 2302, testId: 13, severity: "Low", riskAccepted: true })],
  14: [findingOf(2401, 14, "Medium")],
  12: [findingOf(2201, 12, "Medium")],
  10: [findingOf(2001, 10, "Critical")],
};

function givenDefectDojo(options: FakeDefectDojoOptions = {}): FakeDefectDojo {
  doubles.defectDojo = createFakeDefectDojo({ tests: [...RUNTIME_TESTS, ...CI_TESTS], findings: FINDINGS, ...options });
  return doubles.defectDojo;
}

describe("defectDojo.getExposedSecretsSummary", () => {
  let mockContext: ReturnType<typeof createMockedContext>;

  async function getSummary(input: Partial<ExposedSecretsSummaryInput> = {}): Promise<FindingsSummary> {
    return createCaller(mockContext).defectDojo.getExposedSecretsSummary({
      level: "runtime",
      namespace: DEMO_NAMESPACE,
      ...input,
    } as ExposedSecretsSummaryInput);
  }

  async function getParts(input: Partial<ExposedSecretsSummaryInput> = {}): Promise<FindingsSummaryPart[]> {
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
    it("holds one part: the active exposed secrets of the clusters of the Stages, by severity", async () => {
      const parts = await getParts();

      expect(parts).toEqual([
        {
          scanType: RUNTIME_SCAN_TYPE,
          state: "data",
          counts: countsOf({ High: 2, Medium: 1 }),
          total: 3,
          lastUpload: null,
          truncated: false,
        },
      ]);
    });

    it("counts one cluster and one namespace of it, and leaves the vulnerability reports out", async () => {
      const [part] = await getParts({ clusters: ["remote-cluster"], workloadNamespace: "demo-prod" });

      expect(part).toMatchObject({ state: "data", counts: countsOf({ Medium: 1 }), total: 1 });
    });

    it("counts what the list of the same scope lists: the total is the list's total", async () => {
      const list = await createCaller(mockContext).defectDojo.getExposedSecrets({
        level: "runtime",
        namespace: DEMO_NAMESPACE,
      });
      const [part] = await getParts();

      expect(list.state === "data" && list.total).toBe(part?.total);
    });
  });

  describe("a triaged state at Runtime", () => {
    it("counts the rows of open tests: the false positive of a closed test is not counted", async () => {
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
  });

  describe("the Code scope", () => {
    it("holds the Gitleaks part only, of every codebase of the tenant, and no Semgrep or image finding", async () => {
      const parts = await getParts({ level: "code" });

      expect(parts).toEqual([
        {
          scanType: GITLEAKS,
          state: "data",
          counts: countsOf({ High: 1, Medium: 1 }),
          total: 2,
          lastUpload: null,
          truncated: false,
        },
      ]);
    });

    it("counts one codebase", async () => {
      const [part] = await getParts({ level: "code", codebase: "demo-app" });

      expect(part).toMatchObject({ counts: countsOf({ High: 1 }), total: 1 });
    });

    it("counts the fixed secrets under Mitigated, and the triaged ones under their state", async () => {
      const [riskAccepted] = await getParts({ level: "code", state: "riskAccepted" });

      expect(riskAccepted).toMatchObject({ state: "data", counts: countsOf({ Low: 1 }), total: 1 });
    });

    it("counts what the list of the same scope lists: the total is the list's total", async () => {
      const list = await createCaller(mockContext).defectDojo.getExposedSecrets({
        level: "code",
        namespace: DEMO_NAMESPACE,
      });
      const [part] = await getParts({ level: "code" });

      expect(list.state === "data" && list.total).toBe(part?.total);
    });
  });

  describe("a part without a finding", () => {
    it("is clean, with the date of the newest open test, when a test is open", async () => {
      givenDefectDojo({ findings: { ...FINDINGS, 13: [], 14: [] } });

      const [part] = await getParts({ level: "code" });

      expect(part).toEqual({
        scanType: GITLEAKS,
        state: "clean",
        counts: NO_FINDING_COUNTS,
        total: 0,
        lastUpload: expect.any(String),
        truncated: false,
      });
    });

    it("is not running at Runtime when every test of the scope is closed", async () => {
      givenDefectDojo({ tests: [secrets(5, { buildId: "" })], findings: {} });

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

    it("has no scan data when the scope has no test", async () => {
      const [part] = await getParts({ clusters: ["nowhere"] });

      expect(part).toMatchObject({ scanType: RUNTIME_SCAN_TYPE, state: "noScanData", total: 0, lastUpload: null });
    });
  });

  describe("newestOnly", () => {
    it("reads the newest open test and nothing else: one request, no count", async () => {
      const defectDojo = givenDefectDojo({ tests: [secrets(1, { updated: "2026-11-25T08:00:00Z" })], findings: {} });
      const listFindings = vi.spyOn(defectDojo, "listFindings");
      const newestOpenTest = vi.spyOn(defectDojo, "newestOpenTest");

      const parts = await getParts({ newestOnly: true });

      expect(newestOpenTest).toHaveBeenCalledTimes(1);
      expect(listFindings).not.toHaveBeenCalled();
      expect(parts).toEqual([
        {
          scanType: RUNTIME_SCAN_TYPE,
          state: "clean",
          counts: NO_FINDING_COUNTS,
          total: 0,
          lastUpload: "2026-11-25T08:00:00Z",
          truncated: false,
        },
      ]);
    });

    it("returns the date of the newest open test of the Code scope", async () => {
      const [part] = await getParts({ level: "code", codebase: "demo-app", newestOnly: true });

      expect(part).toMatchObject({ scanType: GITLEAKS, state: "clean", total: 0, lastUpload: GITLEAKS_UPLOAD });
    });

    it("reads no count even where the scope holds findings: it is the date of a list that has no row", async () => {
      const defectDojo = givenDefectDojo();
      const listFindings = vi.spyOn(defectDojo, "listFindings");

      const [part] = await getParts({ newestOnly: true });

      expect(listFindings).not.toHaveBeenCalled();
      expect(part).toMatchObject({ state: "clean", counts: NO_FINDING_COUNTS, total: 0 });
    });

    it("tells a scope whose tests are all closed from a scope with no test", async () => {
      givenDefectDojo({ tests: [secrets(5, { buildId: "" })], findings: {} });

      const [notRunning] = await getParts({ newestOnly: true });
      const [noScanData] = await getParts({ clusters: ["nowhere"], newestOnly: true });

      expect(notRunning).toMatchObject({ state: "notRunning", lastUpload: null });
      expect(noScanData).toMatchObject({ state: "noScanData", lastUpload: null });
    });

    it("says DefectDojo is unreachable when the read of the newest test fails", async () => {
      givenDefectDojo({ outage: "unreachable", outageOn: ["newestOpenTest"] });

      await expect(getSummary({ newestOnly: true })).resolves.toEqual({ state: "unreachable" });
    });
  });

  describe("what the summary asks DefectDojo", () => {
    it("reads the five severities of a part as counts of one row far past the end, and no test", async () => {
      const defectDojo = givenDefectDojo();
      const listFindings = vi.spyOn(defectDojo, "listFindings");
      const newestOpenTest = vi.spyOn(defectDojo, "newestOpenTest");

      await getParts({ level: "code" });

      expect(listFindings).toHaveBeenCalledTimes(5);
      for (const [query] of listFindings.mock.calls) {
        expect(query).toMatchObject({ limit: 1, offset: COUNT_OFFSET, state: "active" });
        expect(query.severities).toHaveLength(1);
        expect(query.withTests).toBeFalsy();
      }
      expect(newestOpenTest).not.toHaveBeenCalled();
    });

    it("reads one open test more for a part whose five counts are zero", async () => {
      const defectDojo = givenDefectDojo({ tests: [secrets(1)], findings: {} });
      const listFindings = vi.spyOn(defectDojo, "listFindings");
      const newestOpenTest = vi.spyOn(defectDojo, "newestOpenTest");

      await getParts();

      expect(listFindings).toHaveBeenCalledTimes(5);
      expect(newestOpenTest).toHaveBeenCalledTimes(1);
    });

    it("reads the most severe findings once under a triaged state, with their tests, and counts none", async () => {
      const defectDojo = givenDefectDojo();
      const listFindings = vi.spyOn(defectDojo, "listFindings");

      await getParts({ state: "falsePositive" });

      expect(listFindings).toHaveBeenCalledTimes(1);
      expect(listFindings.mock.calls[0]?.[0]).toMatchObject({ withTests: true, state: "falsePositive" });
    });
  });

  describe("the cost of the page", () => {
    it("reads the scope and both lists in 3 DefectDojo calls when both lists fit one page: the products, a findings read each", async () => {
      const defectDojo = givenDefectDojo();
      const reads = (["listProductsWithTagText", "listFindings", "hasTests", "newestOpenTest"] as const).map((method) =>
        vi.spyOn(defectDojo, method)
      );
      const caller = createCaller(mockContext).defectDojo;

      await caller.getFindingsScope({ namespace: DEMO_NAMESPACE });
      const code = await caller.getExposedSecrets({ level: "code", namespace: DEMO_NAMESPACE });
      const runtime = await caller.getExposedSecrets({ level: "runtime", namespace: DEMO_NAMESPACE });

      expect(code.state === "data" && code.total).toBeLessThanOrEqual(PLATFORM_LIST_DEFAULT_PAGE_SIZE);
      expect(runtime.state === "data" && runtime.total).toBeLessThanOrEqual(PLATFORM_LIST_DEFAULT_PAGE_SIZE);
      expect(reads.map((read) => read.mock.calls.length)).toEqual([1, 2, 0, 0]);
    });
  });

  describe("the input", () => {
    it.each([
      ["the Image level, which has no list of secrets", { level: "image" }],
      ["a severity, which a tile press must not change the counts by", { severity: "High" }],
      ["a page", { page: 1 }],
      ["the Mitigated state at Runtime", { state: "mitigated" }],
    ])("refuses %s", async (_, input) => {
      await expect(getSummary(input as Partial<ExposedSecretsSummaryInput>)).rejects.toThrow();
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
  });
});
