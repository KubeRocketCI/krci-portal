import {
  k8sApplicationConfig,
  k8sStageConfig,
  securityLineLevelsSchema,
  type CodebaseScanRef,
  type CodebaseSecurityLine,
} from "@my-project/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockedContext } from "../../../../__mocks__/context.js";
import { K8sClient } from "../../../../clients/k8s/index.js";
import { createCaller } from "../../../index.js";
import {
  DEMO_CLUSTER,
  DEMO_CODEBASE,
  DEMO_CONTAINER,
  DEMO_IMAGE,
  DEMO_NAMESPACE,
  DEMO_WORKLOAD,
  DEPLOYED_CLUSTER,
  GITLEAKS,
  GRYPE,
  SEMGREP,
  TRIVY,
  activeFindings,
  countsOf,
  createFakeDefectDojo,
  givenCluster,
  givenCodebaseForbidden,
  makeApplication,
  makeBranch,
  makeCodebase,
  makeImageStream,
  makeImageTest,
  makeRuntimeTest,
  makeStage,
  makeTest,
  makeTriagedFinding,
  spyOnReads,
  type FakeDefectDojo,
  type FakeDefectDojoOptions,
} from "../../__fixtures__/testDoubles.js";
import { clearSecurityOverviewCache } from "../../securityOverview/cache.js";

const doubles = vi.hoisted(() => ({ defectDojo: null as FakeDefectDojo | null }));

vi.mock("../../../../clients/defectDojo/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../clients/defectDojo/index.js")>()),
  createDefectDojoClient: () => doubles.defectDojo,
}));

vi.mock("../../../../clients/k8s/index.js", () => ({ K8sClient: vi.fn() }));

function givenDefectDojo(options: FakeDefectDojoOptions = {}): FakeDefectDojo {
  const defectDojo = createFakeDefectDojo(options);
  doubles.defectDojo = defectDojo;
  return defectDojo;
}

const codeRef = (scanner: string): CodebaseScanRef => ({ level: "code", branch: "main", scanner, image: null });

const imageRef = (scanner: string, image = DEMO_IMAGE): CodebaseScanRef => ({
  level: "image",
  branch: "main",
  scanner,
  image,
});

/** A Stage of the demo Deployment and the Application that deploys the demo codebase to it. */
const environment = (stage: string, order: number) => [
  makeStage({ name: stage, namespace: `demo-${stage}`, order }),
  makeApplication({ name: `demo-${stage}-demo-app`, stage }),
];

/** An open test of a report of the demo-app container in the demo Environment `stage`. */
const runtimeTestIn = (stage: string, id: number, reportKind = "vulnerabilityreport") =>
  makeRuntimeTest({ id, namespace: `demo-${stage}`, application: `demo-${stage}-demo-app`, reportKind });

describe("defectDojo.getCodebaseSecurityLine", () => {
  let mockContext: ReturnType<typeof createMockedContext>;
  const input = { namespace: DEMO_NAMESPACE, name: DEMO_CODEBASE };

  function getLine(): Promise<CodebaseSecurityLine> {
    return createCaller(mockContext).defectDojo.getCodebaseSecurityLine(input);
  }

  async function getLevels() {
    const line = await getLine();
    if (line.state !== "data") {
      throw new Error(`Expected data, got ${line.state}`);
    }
    return line.levels;
  }

  /** The tab's answer for the same codebase, reduced to the facts the line carries. */
  async function getTabLevels() {
    const tab = await createCaller(mockContext).defectDojo.getCodebaseFindings(input);
    if (tab.state !== "data") {
      throw new Error(`Expected data, got ${tab.state}`);
    }
    return securityLineLevelsSchema.parse(tab.levels);
  }

  beforeEach(() => {
    mockContext = createMockedContext();
    vi.stubEnv("DEFECTDOJO_URL", "http://defectdojo.example.test");
    vi.stubEnv("DEFECTDOJO_TOKEN", "service-token");
    givenCluster();
    givenDefectDojo();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    clearSecurityOverviewCache();
    doubles.defectDojo = null;
  });

  describe("the states of the line", () => {
    it.each([
      ["URL", "DEFECTDOJO_URL"],
      ["token", "DEFECTDOJO_TOKEN"],
    ])("says DefectDojo is not configured without the %s, and reads nothing from the cluster", async (_, variable) => {
      vi.stubEnv(variable, "");
      // The mocked context built a client of its own.
      vi.mocked(K8sClient).mockClear();

      await expect(getLine()).resolves.toEqual({ state: "notConfigured" });
      expect(K8sClient).not.toHaveBeenCalled();
    });

    it("says DefectDojo is not configured when the client says so", async () => {
      givenDefectDojo({ outage: "notConfigured" });

      await expect(getLine()).resolves.toEqual({ state: "notConfigured" });
    });

    it("says DefectDojo is unreachable when it cannot list the tests", async () => {
      givenDefectDojo({ outage: "unreachable", tests: [makeTest({ id: 1, scanType: SEMGREP })] });

      await expect(getLine()).resolves.toEqual({ state: "unreachable" });
    });

    it("says DefectDojo is unreachable, with no level, when it fails on the counts of one scan", async () => {
      givenDefectDojo({
        outage: "unreachable",
        outageOn: ["getSeverityCounts"],
        tests: [makeTest({ id: 1, scanType: SEMGREP }), makeTest({ id: 2, scanType: GITLEAKS })],
      });

      await expect(getLine()).resolves.toEqual({ state: "unreachable" });
    });

    it("rejects a caller who cannot read the codebase with FORBIDDEN, before it asks DefectDojo, as the tab", async () => {
      const defectDojo = givenDefectDojo({ tests: [makeTest({ id: 1, scanType: SEMGREP })] });
      const listTests = vi.spyOn(defectDojo, "listTests");
      givenCodebaseForbidden();

      await expect(getLine()).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(listTests).not.toHaveBeenCalled();
    });

    it("leaves out a scan the client has no counts for: the level has no scan to judge, not a clean one", async () => {
      const defectDojo = givenDefectDojo({ tests: [makeTest({ id: 1, scanType: SEMGREP })] });
      vi.spyOn(defectDojo, "getSeverityCounts").mockResolvedValue({ state: "noScanData" });

      await expect(getLevels()).resolves.toMatchObject({ code: { scans: [] } });
    });
  });

  describe("the requests to DefectDojo", () => {
    it("are the CI tests, the tests of each Environment and one count of the active findings per candidate", async () => {
      givenCluster(DEPLOYED_CLUSTER);
      const defectDojo = givenDefectDojo({
        tests: [
          makeTest({ id: 1, scanType: SEMGREP }),
          makeTest({ id: 2, scanType: GITLEAKS }),
          makeImageTest({ id: 3, scanType: TRIVY, image: DEMO_IMAGE }),
          makeRuntimeTest({ id: 10 }),
          makeRuntimeTest({ id: 11, reportKind: "exposedsecretreport" }),
          makeRuntimeTest({ id: 12, container: "worker", buildId: "" }),
        ],
        findings: { 1: activeFindings(1, "High", 1), 10: activeFindings(10, "Critical", 1) },
      });
      const listTests = vi.spyOn(defectDojo, "listTests");
      const counts = vi.spyOn(defectDojo, "getSeverityCounts");

      await getLine();

      expect(listTests).toHaveBeenCalledTimes(2);
      const countedTests = counts.mock.calls.map(([scope]) => ("testId" in scope ? scope.testId : null));
      expect(countedTests.sort((a, b) => Number(a) - Number(b))).toEqual([1, 2, 3, 10, 11]);
      expect(new Set(counts.mock.calls.map(([, options]) => JSON.stringify(options)))).toEqual(
        new Set([JSON.stringify({ state: "active", testExists: true })])
      );
    });

    it("skip the CI tests when the default branch has no CodebaseBranch", async () => {
      givenCluster([makeCodebase(), makeBranch("feature-login"), makeImageStream(DEMO_IMAGE)]);
      const listTests = vi.spyOn(givenDefectDojo(), "listTests");

      await getLine();

      expect(listTests).not.toHaveBeenCalled();
    });

    it("are 13 with three Environments, the budget of the Overview tab: no more than the reads of the tab", async () => {
      givenCluster([...DEMO_CLUSTER, ...environment("dev", 0), ...environment("qa", 1), ...environment("prod", 2)]);
      const defectDojo = givenDefectDojo({
        tests: [
          makeTest({ id: 1, scanType: SEMGREP }),
          makeTest({ id: 2, scanType: GITLEAKS }),
          makeImageTest({ id: 3, scanType: TRIVY, image: DEMO_IMAGE }),
          makeImageTest({ id: 4, scanType: GRYPE, image: DEMO_IMAGE }),
          makeImageTest({ id: 5, scanType: TRIVY, image: "busybox" }),
          makeImageTest({ id: 6, scanType: GRYPE, image: "busybox" }),
          runtimeTestIn("dev", 41),
          runtimeTestIn("dev", 42, "exposedsecretreport"),
          makeRuntimeTest({ id: 43, container: "worker", buildId: "" }),
          runtimeTestIn("prod", 44),
        ],
        findings: {
          3: [...activeFindings(3, "Critical", 1), makeTriagedFinding({ id: 3900, testId: 3 })],
          41: activeFindings(41, "High", 2),
          42: activeFindings(42, "Critical", 1),
          44: activeFindings(44, "High", 2),
        },
      });
      const reads = spyOnReads(defectDojo);

      await getLine();

      const calls = reads.map((read) => read.mock.calls.length);
      // One read of the default branch's tests and one per Environment; one count per scan and per open report of a
      // running container, whatever its triaged findings.
      expect(calls).toEqual([1 + 3, 6 + 3, 0]);
      const countedTests = reads[1].mock.calls.map(([scope]) => ("testId" in scope ? scope.testId : null));
      expect(new Set(countedTests).size).toBe(countedTests.length);
    });

    it("leave out the scans that the Code and Image part of the Security overview has just counted: both read the default branch", async () => {
      givenCluster(DEPLOYED_CLUSTER);
      const defectDojo = givenDefectDojo({
        tests: [
          makeTest({ id: 1, scanType: SEMGREP }),
          makeImageTest({ id: 3, scanType: TRIVY, image: DEMO_IMAGE }),
          makeRuntimeTest({ id: 10 }),
        ],
      });
      const counts = vi.spyOn(defectDojo, "getSeverityCounts");

      await createCaller(mockContext).defectDojo.getSecurityOverviewCodebases({ namespace: DEMO_NAMESPACE });
      expect(counts).toHaveBeenCalledTimes(2);
      await getLine();

      expect(counts).toHaveBeenCalledTimes(3);
      expect(counts).toHaveBeenLastCalledWith({ testId: 10 }, { state: "active", testExists: true });
    });
  });

  describe("the Code and Image levels", () => {
    it("carry each scan of the default branch with its active counts and date: a Critical secret beside High 2", async () => {
      givenDefectDojo({
        tests: [
          makeTest({ id: 1, scanType: SEMGREP, updated: "2026-11-23T10:00:00Z" }),
          makeTest({ id: 2, scanType: GITLEAKS, updated: "2026-11-24T09:00:00Z" }),
        ],
        findings: {
          1: [...activeFindings(1, "High", 2), makeTriagedFinding({ id: 1900, testId: 1, severity: "Critical" })],
          2: activeFindings(2, "Critical", 1),
        },
      });

      const { code, image } = await getLevels();

      expect(code.scans).toEqual([
        { ref: codeRef(SEMGREP), date: "2026-11-23T10:00:00Z", counts: countsOf({ High: 2 }) },
        { ref: codeRef(GITLEAKS), date: "2026-11-24T09:00:00Z", counts: countsOf({ Critical: 1 }) },
      ]);
      expect(image.scans).toEqual([]);
    });

    it("carry both scanners of one image, each with its own counts: never their sum", async () => {
      givenDefectDojo({
        tests: [
          makeImageTest({ id: 1, scanType: TRIVY, image: DEMO_IMAGE }),
          makeImageTest({ id: 2, scanType: GRYPE, image: DEMO_IMAGE }),
        ],
        findings: {
          1: [...activeFindings(1, "Critical", 1), ...activeFindings(1, "High", 2, 10)],
          2: [...activeFindings(2, "Critical", 1), ...activeFindings(2, "High", 1, 10)],
        },
      });

      const { image } = await getLevels();

      expect(image.scans).toEqual([
        { ref: imageRef(TRIVY), date: "2026-11-23T10:00:00Z", counts: countsOf({ Critical: 1, High: 2 }) },
        { ref: imageRef(GRYPE), date: "2026-11-23T10:00:00Z", counts: countsOf({ Critical: 1, High: 1 }) },
      ]);
    });

    it("carry a clean scan of the default branch with zero counts, whatever another branch holds", async () => {
      givenCluster([...DEMO_CLUSTER, makeBranch("feature-login")]);
      givenDefectDojo({
        tests: [
          makeTest({ id: 1, scanType: SEMGREP }),
          makeTest({ id: 2, scanType: SEMGREP, branchTag: "feature-login" }),
        ],
        findings: { 2: activeFindings(2, "Critical", 1) },
      });

      const { code } = await getLevels();

      expect(code.scans).toEqual([{ ref: codeRef(SEMGREP), date: "2026-11-23T10:00:00Z", counts: countsOf({}) }]);
    });

    it("carry no scan without a scan of the default branch", async () => {
      givenCluster([...DEMO_CLUSTER, makeBranch("feature-login")]);
      givenDefectDojo({ tests: [makeTest({ id: 2, scanType: SEMGREP, branchTag: "feature-login" })] });

      await expect(getLevels()).resolves.toMatchObject({ code: { scans: [] }, image: { scans: [] } });
    });

    it("carry the newest test of a scan only: an older test of the same scanner and branch is no scan", async () => {
      givenDefectDojo({
        tests: [
          makeTest({ id: 1, scanType: SEMGREP, updated: "2026-11-20T10:00:00Z" }),
          makeTest({ id: 2, scanType: SEMGREP, updated: "2026-11-23T10:00:00Z" }),
        ],
        findings: { 1: activeFindings(1, "Critical", 3) },
      });

      const { code } = await getLevels();

      expect(code.scans).toEqual([{ ref: codeRef(SEMGREP), date: "2026-11-23T10:00:00Z", counts: countsOf({}) }]);
    });
  });

  describe("the Runtime level", () => {
    beforeEach(() => givenCluster(DEPLOYED_CLUSTER));

    it("carries the active counts of both reports of a container and its Environment: a Critical secret beside High 2", async () => {
      givenDefectDojo({
        tests: [
          makeRuntimeTest({ id: 10, updated: "2026-12-09T10:42:50Z" }),
          makeRuntimeTest({ id: 11, reportKind: "exposedsecretreport", updated: "2026-12-09T10:40:00Z" }),
        ],
        findings: { 10: activeFindings(10, "High", 2), 11: activeFindings(11, "Critical", 1) },
      });

      const { runtime } = await getLevels();

      expect(runtime.environments).toEqual([
        {
          cdPipeline: "demo",
          stage: "dev",
          containers: [
            {
              state: "running",
              workload: DEMO_WORKLOAD,
              container: DEMO_CONTAINER,
              date: "2026-12-09T10:42:50Z",
              vulnerabilities: { counts: countsOf({ High: 2 }) },
              secrets: { counts: countsOf({ Critical: 1 }) },
            },
          ],
        },
      ]);
    });

    it("carries a report the client has no counts for as none, as the tab: no scan data, not clean", async () => {
      const defectDojo = givenDefectDojo({
        tests: [makeRuntimeTest({ id: 10 }), makeRuntimeTest({ id: 11, reportKind: "exposedsecretreport" })],
        findings: { 10: activeFindings(10, "High", 1) },
      });
      const counts = defectDojo.getSeverityCounts.bind(defectDojo);
      vi.spyOn(defectDojo, "getSeverityCounts").mockImplementation(async (scope, options) =>
        "testId" in scope && scope.testId === 11 ? { state: "noScanData" } : counts(scope, options)
      );

      const levels = await getLevels();

      expect(levels.runtime.environments[0].containers).toMatchObject([
        { state: "running", vulnerabilities: { counts: countsOf({ High: 1 }) }, secrets: null },
      ]);
      expect(levels).toEqual(await getTabLevels());
    });

    it("carries no closed report, and a container with only closed tests as not running", async () => {
      givenDefectDojo({
        tests: [
          makeRuntimeTest({ id: 10 }),
          makeRuntimeTest({ id: 11, reportKind: "exposedsecretreport", buildId: "" }),
          makeRuntimeTest({ id: 12, container: "worker", buildId: "" }),
        ],
        findings: {
          10: activeFindings(10, "Medium", 1),
          11: activeFindings(11, "Critical", 1),
          12: activeFindings(12, "Critical", 1),
        },
      });

      const { runtime } = await getLevels();

      expect(runtime.environments[0].containers).toEqual([
        {
          state: "running",
          workload: DEMO_WORKLOAD,
          container: DEMO_CONTAINER,
          date: "2026-11-23T10:00:00Z",
          vulnerabilities: { counts: countsOf({ Medium: 1 }) },
          secrets: null,
        },
        { state: "notRunning", workload: DEMO_WORKLOAD, container: "worker" },
      ]);
    });

    it("carries every Environment of the codebase in the order of its Stages, also one without a container", async () => {
      givenCluster([...DEMO_CLUSTER, ...environment("dev", 0), ...environment("qa", 1), ...environment("prod", 2)]);
      givenDefectDojo({ tests: [runtimeTestIn("prod", 10)], findings: { 10: activeFindings(10, "Low", 1) } });

      const { runtime } = await getLevels();

      expect(runtime.environments.map(({ stage, containers }) => [stage, containers.length])).toEqual([
        ["dev", 0],
        ["qa", 0],
        ["prod", 1],
      ]);
    });

    it("has no Environment for a codebase that no Application deploys", async () => {
      givenCluster(DEMO_CLUSTER);
      givenDefectDojo({ tests: [makeRuntimeTest({ id: 10 })], findings: { 10: activeFindings(10, "Critical", 1) } });

      await expect(getLevels()).resolves.toMatchObject({ runtime: { environments: [] } });
    });

    it.each([
      ["Applications", k8sApplicationConfig],
      ["Stages", k8sStageConfig],
    ])("has no Environment for a user who may not list the %s", async (_, config) => {
      givenCluster(DEPLOYED_CLUSTER, { forbidden: [config] });
      givenDefectDojo({ tests: [makeRuntimeTest({ id: 10 })], findings: { 10: activeFindings(10, "Critical", 1) } });

      await expect(getLevels()).resolves.toMatchObject({ runtime: { environments: [] } });
    });

    it("reads a Stage whose namespace is not named after its Deployment and Environment by its spec.namespace", async () => {
      givenCluster([
        ...DEMO_CLUSTER,
        makeStage({ name: "shadow", namespace: "team-sandbox" }),
        makeApplication({ name: "demo-shadow-demo-app", stage: "shadow" }),
      ]);
      const defectDojo = givenDefectDojo({
        tests: [makeRuntimeTest({ id: 10, namespace: "team-sandbox", application: "demo-shadow-demo-app" })],
        findings: { 10: activeFindings(10, "High", 1) },
      });
      const listTests = vi.spyOn(defectDojo, "listTests");

      const { runtime } = await getLevels();

      expect(listTests).toHaveBeenCalledWith({
        tags: ["k8s-cluster:in-cluster", "k8s-namespace:team-sandbox", "app:demo-shadow-demo-app"],
      });
      expect(runtime.environments).toMatchObject([
        { cdPipeline: "demo", stage: "shadow", containers: [{ vulnerabilities: { counts: countsOf({ High: 1 }) } }] },
      ]);
    });
  });

  it("carries the facts the tab's level cards read: its answer reduced to them, in its order, ties included", async () => {
    givenCluster([...DEMO_CLUSTER, ...environment("dev", 0), ...environment("prod", 1)]);
    givenDefectDojo({
      tests: [
        makeTest({ id: 1, scanType: SEMGREP }),
        makeTest({ id: 2, scanType: GITLEAKS }),
        makeImageTest({ id: 3, scanType: TRIVY, image: DEMO_IMAGE }),
        makeImageTest({ id: 4, scanType: GRYPE, image: DEMO_IMAGE }),
        runtimeTestIn("dev", 10),
        runtimeTestIn("dev", 11, "exposedsecretreport"),
        makeRuntimeTest({ id: 12, container: "worker", buildId: "" }),
        runtimeTestIn("prod", 13),
      ],
      findings: {
        1: activeFindings(1, "High", 1),
        2: activeFindings(2, "High", 1),
        3: activeFindings(3, "Critical", 1),
        4: [...activeFindings(4, "Critical", 1), makeTriagedFinding({ id: 4900, testId: 4 })],
        10: activeFindings(10, "High", 1),
        11: activeFindings(11, "Critical", 1),
        13: activeFindings(13, "High", 1),
      },
    });

    const levels = await getLevels();

    expect(levels).toEqual(await getTabLevels());
    expect(levels.image.scans.map(({ ref }) => ref.scanner)).toEqual([TRIVY, GRYPE]);
    expect(levels.runtime.environments.map(({ stage }) => stage)).toEqual(["dev", "prod"]);
  });

  describe("the default branch", () => {
    it("is compared as written: a test of develop is no scan of the default branch Develop", async () => {
      givenCluster([
        makeCodebase(DEMO_CODEBASE, "Develop"),
        makeBranch("Develop"),
        makeBranch("develop"),
        makeImageStream(DEMO_IMAGE),
      ]);
      givenDefectDojo({
        tests: [
          makeTest({ id: 1, scanType: SEMGREP, branchTag: "Develop" }),
          makeTest({ id: 2, scanType: GITLEAKS, branchTag: "develop" }),
        ],
        findings: { 1: activeFindings(1, "Low", 1), 2: activeFindings(2, "Critical", 1) },
      });

      const { code } = await getLevels();

      expect(code.scans.map(({ ref, counts }) => [ref.branch, ref.scanner, counts])).toEqual([
        ["Develop", SEMGREP, countsOf({ Low: 1 })],
      ]);
    });

    it("has no scan when no CodebaseBranch has it, as on the tab", async () => {
      givenCluster([makeCodebase(), makeBranch("feature-login"), makeImageStream(DEMO_IMAGE)]);
      givenDefectDojo({
        tests: [makeTest({ id: 1, scanType: SEMGREP })],
        findings: { 1: activeFindings(1, "Critical", 1) },
      });

      await expect(getLevels()).resolves.toMatchObject({ code: { scans: [] }, image: { scans: [] } });
    });
  });
});
