import {
  codebaseBranchLabels,
  k8sCodebaseBranchConfig,
  k8sCodebaseConfig,
  k8sCodebaseImageStreamConfig,
  type SecurityOverviewCodebases,
  type SecurityOverviewCodebasesInput,
} from "@my-project/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockedContext } from "../../../../__mocks__/context.js";
import { K8sClient } from "../../../../clients/k8s/index.js";
import { createCaller } from "../../../index.js";
import type { KubeObject } from "../../__fixtures__/kubeReader.js";
import {
  DEMO_CODEBASE,
  DEMO_IMAGE,
  DEMO_NAMESPACE,
  GITLEAKS,
  GRYPE,
  SEMGREP,
  TRIVY,
  codebaseTags,
  createFakeDefectDojo,
  givenCluster,
  makeBranch,
  makeCodebase,
  makeImageStream,
  makeFindingsOf,
  makeImageTest,
  makeTest,
  makeTriagedFinding,
  type FakeDefectDojo,
  type FakeDefectDojoOptions,
} from "../../__fixtures__/testDoubles.js";
import { clearSecurityOverviewCache } from "../../securityOverview/cache.js";
import { CODEBASES_UNREADABLE } from "./index.js";

const doubles = vi.hoisted(() => ({ defectDojo: null as FakeDefectDojo | null }));

vi.mock("../../../../clients/defectDojo/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../clients/defectDojo/index.js")>()),
  createDefectDojoClient: () => doubles.defectDojo,
}));

vi.mock("../../../../clients/k8s/index.js", () => ({ K8sClient: vi.fn() }));

/** The DefectDojo requests a cold load of the projects part may make on the testbed. */
const PROJECTS_REQUEST_BUDGET = 10;

const THIRD_PARTY_IMAGE = "docker.io/library/nginx";

const TESTS = [
  makeTest({ id: 1, scanType: SEMGREP, updated: "2026-11-22T10:00:00Z" }),
  makeTest({ id: 2, scanType: SEMGREP }),
  makeTest({ id: 3, scanType: GITLEAKS }),
  makeImageTest({ id: 4, scanType: TRIVY, image: THIRD_PARTY_IMAGE }),
  makeImageTest({ id: 5, scanType: GRYPE, image: DEMO_IMAGE }),
  makeImageTest({ id: 6, scanType: TRIVY, image: DEMO_IMAGE }),
];

const FINDINGS = {
  1: makeFindingsOf(TESTS[0], ["Critical", "Critical", "Critical"]),
  2: makeFindingsOf(TESTS[1], ["Critical", "High"]),
  4: makeFindingsOf(TESTS[3], ["Low"]),
  5: makeFindingsOf(TESTS[4], ["High", "High"]),
  6: makeFindingsOf(TESTS[5], ["High", "High", "High"]),
};

/** A scan of a branch whose CodebaseBranch is gone, and one of a branch that has one, and of the default branch. */
const OLD_BRANCH_TEST = makeTest({ id: 7, scanType: SEMGREP, branchTag: "old" });
const FEATURE_TEST = makeTest({ id: 8, scanType: SEMGREP, branchTag: "feature/x" });

/** Scans of a codebase tag that no Codebase has: the Codebase was deleted, its product stays. */
const GONE_TESTS = ["main", "develop"].map((branchTag, index) =>
  makeTest({
    id: 20 + index,
    scanType: SEMGREP,
    branchTag,
    tags: codebaseTags("gone-app"),
    product: { id: 8, name: "gone-app", url: "https://defectdojo.example.test/asset/8" },
  })
);

const CLUSTER: KubeObject[] = [
  makeCodebase(),
  makeBranch("main"),
  makeBranch("feature/x"),
  makeImageStream(DEMO_IMAGE),
];

function givenDefectDojo(options: FakeDefectDojoOptions = {}): FakeDefectDojo {
  doubles.defectDojo = createFakeDefectDojo({ tests: TESTS, findings: FINDINGS, ...options });
  return doubles.defectDojo;
}

describe("defectDojo.getSecurityOverviewCodebases", () => {
  let mockContext: ReturnType<typeof createMockedContext>;

  async function getCodebases(input: Partial<SecurityOverviewCodebasesInput> = {}): Promise<SecurityOverviewCodebases> {
    return createCaller(mockContext).defectDojo.getSecurityOverviewCodebases({ namespace: DEMO_NAMESPACE, ...input });
  }

  async function getData(input: Partial<SecurityOverviewCodebasesInput> = {}) {
    const result = await getCodebases(input);
    if (result.state !== "data") {
      throw new Error(`Expected data, got ${result.state}`);
    }
    return result;
  }

  beforeEach(() => {
    mockContext = createMockedContext();
    vi.stubEnv("DEFECTDOJO_URL", "http://defectdojo.example.test");
    vi.stubEnv("DEFECTDOJO_TOKEN", "service-token");
    givenCluster(CLUSTER);
    givenDefectDojo();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    clearSecurityOverviewCache();
    doubles.defectDojo = null;
  });

  describe("the scans of a project", () => {
    it("are the newest test of each scanner and image of its default branch, counted by severity; two scanners of one image are two scans", async () => {
      const { codebases } = await getData();

      expect(codebases).toHaveLength(1);
      expect(codebases[0]).toMatchObject({ codebase: DEMO_CODEBASE, known: true, defaultBranch: "main" });
      expect(
        codebases[0].scans.map(({ ref, ownImage, counts }) => [ref.level, ref.scanner, ref.image, ownImage, counts])
      ).toEqual([
        ["code", SEMGREP, null, false, { Critical: 1, High: 1, Medium: 0, Low: 0, Info: 0 }],
        ["code", GITLEAKS, null, false, { Critical: 0, High: 0, Medium: 0, Low: 0, Info: 0 }],
        ["image", TRIVY, DEMO_IMAGE, true, { Critical: 0, High: 3, Medium: 0, Low: 0, Info: 0 }],
        ["image", GRYPE, DEMO_IMAGE, true, { Critical: 0, High: 2, Medium: 0, Low: 0, Info: 0 }],
        ["image", TRIVY, THIRD_PARTY_IMAGE, false, { Critical: 0, High: 0, Medium: 0, Low: 1, Info: 0 }],
      ]);
      expect(codebases[0].scans[0]).toMatchObject({ testUrl: TESTS[1].url, date: TESTS[1].updated, version: "" });
    });

    it("are read on the default branch only, from one list of the tenant's tests: a scan of another branch is not counted", async () => {
      const defectDojo = givenDefectDojo({ tests: [...TESTS, OLD_BRANCH_TEST, FEATURE_TEST] });
      const listTests = vi.spyOn(defectDojo, "listTests");
      const counts = vi.spyOn(defectDojo, "getSeverityCounts");

      const { codebases } = await getData();

      expect(listTests).toHaveBeenCalledTimes(1);
      expect(new Set(codebases[0].scans.map(({ ref }) => ref.branch))).toEqual(new Set(["main"]));
      expect(counts.mock.calls.map(([scope]) => ("testId" in scope ? scope.testId : null)).sort()).toEqual([
        2, 3, 4, 5, 6,
      ]);
    });

    it("are those of the Codebase's default branch for a caller who may not list the CodebaseBranches", async () => {
      givenDefectDojo({ tests: [...TESTS, FEATURE_TEST] });
      givenCluster(CLUSTER, { forbidden: [k8sCodebaseBranchConfig] });

      const { codebases } = await getData();

      expect(codebases[0]).toMatchObject({ defaultBranch: "main" });
      expect(codebases[0].scans.map(({ ref }) => ref.branch)).toEqual(["main", "main", "main", "main", "main"]);
    });

    it("are none when no CodebaseBranch has the default branch: the project names it and has no scan data", async () => {
      const counts = vi.spyOn(givenDefectDojo(), "getSeverityCounts");
      givenCluster([makeCodebase(DEMO_CODEBASE, "develop"), makeBranch("main"), makeImageStream(DEMO_IMAGE)]);

      const { codebases } = await getData();

      expect(codebases).toEqual([{ codebase: DEMO_CODEBASE, known: true, defaultBranch: "develop", scans: [] }]);
      expect(counts).not.toHaveBeenCalled();
    });

    it.each([
      ["names another Project", { [codebaseBranchLabels.codebase]: "other-app" }],
      ["is missing: the operator has not reconciled the Branch", {}],
    ])(
      "are none when the label of the default branch's CodebaseBranch %s, as on the page of the Project",
      async (_, labels: Record<string, string>) => {
        const counts = vi.spyOn(givenDefectDojo(), "getSeverityCounts");
        const main = makeBranch("main");
        main.metadata.labels = labels;
        givenCluster([makeCodebase(), main, makeImageStream(DEMO_IMAGE)]);

        const { codebases } = await getData();

        expect(codebases).toEqual([{ codebase: DEMO_CODEBASE, known: true, defaultBranch: "main", scans: [] }]);
        expect(counts).not.toHaveBeenCalled();
      }
    );
  });

  describe("the default branch", () => {
    it("is matched as written when it is spelled in upper case: the branch of a test is no tag", async () => {
      givenCluster([makeCodebase(DEMO_CODEBASE, "Main"), makeBranch("Release-1.0"), makeBranch("Main")]);
      givenDefectDojo({
        tests: ["Release-1.0", "Main", "main"].map((branchTag, index) =>
          makeTest({ id: 30 + index, scanType: SEMGREP, branchTag })
        ),
      });

      const { codebases } = await getData();

      expect(codebases[0].scans.map(({ ref }) => ref.branch)).toEqual(["Main"]);
    });
  });

  describe("the projects", () => {
    it("name no project for a codebase tag without a value", async () => {
      const unnamed = makeTest({ id: 90, scanType: SEMGREP, tags: codebaseTags("") });
      givenDefectDojo({ tests: [...TESTS, unnamed] });

      const { codebases } = await getData();

      expect(codebases.map(({ codebase }) => codebase)).toEqual([DEMO_CODEBASE]);
    });

    it("are every project by name: a codebase tag without a Codebase has no default branch and no scans, a Codebase without a scan is listed", async () => {
      givenCluster([...CLUSTER, makeCodebase("idle-app"), makeBranch("main", "idle-app")]);
      givenDefectDojo({ tests: [...TESTS, ...GONE_TESTS] });

      const { codebases } = await getData();

      expect(
        codebases.map(({ codebase, known, defaultBranch, scans }) => [codebase, known, defaultBranch, scans.length])
      ).toEqual([
        [DEMO_CODEBASE, true, "main", 5],
        ["gone-app", false, null, 0],
        ["idle-app", true, "main", 0],
      ]);
    });

    it("fail to load for a caller who may not list the Codebases, and read nothing of DefectDojo", async () => {
      const defectDojo = givenDefectDojo();
      const reads = [vi.spyOn(defectDojo, "listTests"), vi.spyOn(defectDojo, "getSeverityCounts")];
      givenCluster(CLUSTER, { forbidden: [k8sCodebaseConfig] });

      await expect(getCodebases()).rejects.toMatchObject({ code: "FORBIDDEN", message: CODEBASES_UNREADABLE });
      expect(reads.map((read) => read.mock.calls.length)).toEqual([0, 0]);
    });

    it("say of no image whose it is for a caller who may not list the CodebaseImageStreams", async () => {
      givenCluster(CLUSTER, { forbidden: [k8sCodebaseImageStreamConfig] });

      const { codebases } = await getData();

      expect(codebases[0].scans.map(({ ref, ownImage }) => [ref.level, ownImage])).toEqual([
        ["code", null],
        ["code", null],
        ["image", null],
        ["image", null],
        ["image", null],
      ]);
    });

    it("leave out a test without a branch, and read an image tag without a value as no image", async () => {
      givenDefectDojo({
        tests: [
          ...TESTS,
          makeTest({ id: 30, scanType: SEMGREP, branchTag: "" }),
          makeTest({ id: 31, scanType: GRYPE, tags: [...codebaseTags(), "oci-image:"] }),
          makeTest({ id: 32, scanType: SEMGREP, branchTag: "", tags: codebaseTags("gone-app") }),
        ],
      });

      const { codebases } = await getData();

      expect(codebases.map(({ codebase }) => codebase)).toEqual([DEMO_CODEBASE]);
      expect(codebases[0].scans.map(({ ref }) => [ref.branch, ref.scanner, ref.image])).toEqual([
        ["main", SEMGREP, null],
        ["main", GITLEAKS, null],
        ["main", TRIVY, DEMO_IMAGE],
        ["main", GRYPE, DEMO_IMAGE],
        ["main", GRYPE, null],
        ["main", TRIVY, THIRD_PARTY_IMAGE],
      ]);
    });
  });

  describe("the reads of DefectDojo", () => {
    it("serve the callers who read the same default branches from one read: one list of the tenant's tests, a count per scan", async () => {
      const defectDojo = givenDefectDojo({ tests: [...TESTS, OLD_BRANCH_TEST] });
      const listTests = vi.spyOn(defectDojo, "listTests");
      const counts = vi.spyOn(defectDojo, "getSeverityCounts");

      const first = await getData();
      givenCluster(CLUSTER, { forbidden: [k8sCodebaseBranchConfig] });
      mockContext = createMockedContext();
      const next = await getData();

      expect(listTests).toHaveBeenCalledTimes(1);
      expect(listTests).toHaveBeenCalledWith({ tags: [`app.edp.epam.com/tenant:${DEMO_NAMESPACE}`] });
      expect(counts).toHaveBeenCalledTimes(5);
      expect(next.codebases).toEqual(first.codebases);
    });

    it("read again for a caller whose default branches differ: the key holds a digest of them", async () => {
      const defectDojo = givenDefectDojo({ tests: [...TESTS, FEATURE_TEST] });
      const listTests = vi.spyOn(defectDojo, "listTests");

      const first = await getData();
      givenCluster([makeCodebase(DEMO_CODEBASE, "feature/x"), makeBranch("main"), makeBranch("feature/x")]);
      mockContext = createMockedContext();
      const next = await getData();

      expect(listTests).toHaveBeenCalledTimes(2);
      expect(first.codebases[0].scans.map(({ ref }) => ref.branch)).toContain("main");
      expect(next.codebases[0]).toMatchObject({ defaultBranch: "feature/x" });
      expect(next.codebases[0].scans.map(({ ref }) => [ref.branch, ref.scanner])).toEqual([["feature/x", SEMGREP]]);
    });

    it("are kept apart for each state and each tenant", async () => {
      const defectDojo = givenDefectDojo();
      const listTests = vi.spyOn(defectDojo, "listTests");

      await getData();
      await getData({ state: "mitigated" });
      await getCodebases({ namespace: "other" });

      expect(listTests.mock.calls.map(([filter]) => filter.tags)).toEqual([
        [`app.edp.epam.com/tenant:${DEMO_NAMESPACE}`],
        [`app.edp.epam.com/tenant:${DEMO_NAMESPACE}`],
        ["app.edp.epam.com/tenant:other"],
      ]);
    });

    it("cost a cold read of the testbed's shape at most the budget: the tenant's tests and a count per default-branch scan", async () => {
      // test-go-app has five scans on main and four on feature-x, krci-gitops three on main.
      const scan = (codebase: string, id: number, scanType: string, branchTag = "main", image?: string) =>
        image
          ? makeImageTest({ id, scanType, branchTag, image, tags: [...codebaseTags(codebase), `oci-image:${image}`] })
          : makeTest({ id, scanType, branchTag, tags: codebaseTags(codebase) });
      const goAppImage = "registry.example.test/krci/test-go-app";
      const defectDojo = givenDefectDojo({
        tests: [
          scan("test-go-app", 41, SEMGREP),
          scan("test-go-app", 42, GITLEAKS),
          scan("test-go-app", 43, TRIVY, "main", goAppImage),
          scan("test-go-app", 44, GRYPE, "main", goAppImage),
          scan("test-go-app", 45, TRIVY, "main", "busybox"),
          scan("test-go-app", 46, SEMGREP, "feature-x"),
          scan("test-go-app", 47, GITLEAKS, "feature-x"),
          scan("test-go-app", 48, TRIVY, "feature-x", goAppImage),
          scan("test-go-app", 49, GRYPE, "feature-x", goAppImage),
          scan("krci-gitops", 51, SEMGREP),
          scan("krci-gitops", 52, GITLEAKS),
          scan("krci-gitops", 53, TRIVY, "main", "registry.example.test/krci/krci-gitops"),
        ],
      });
      givenCluster([
        makeCodebase("test-go-app"),
        makeBranch("main", "test-go-app"),
        makeBranch("feature-x", "test-go-app"),
        makeCodebase("krci-gitops"),
        makeBranch("main", "krci-gitops"),
      ]);
      const reads = (["listTests", "getSeverityCounts"] as const).map((name) => vi.spyOn(defectDojo, name));

      await getData();

      const calls = reads.map((read) => read.mock.calls.length);
      expect(calls).toEqual([1, 5 + 3]);
      expect(calls.reduce((sum, count) => sum + count, 0)).toBeLessThanOrEqual(PROJECTS_REQUEST_BUDGET);
    });
  });

  describe("a state", () => {
    it("counts the findings of that state, Mitigated too", async () => {
      givenDefectDojo({
        findings: { ...FINDINGS, 2: [...FINDINGS[2], makeTriagedFinding({ id: 290, testId: 2, severity: "Medium" })] },
      });

      const { codebases } = await getData({ state: "mitigated" });

      expect(codebases[0].scans[0].counts).toEqual({ Critical: 0, High: 0, Medium: 1, Low: 0, Info: 0 });
    });
  });

  describe("the states", () => {
    it.each([
      ["URL", "DEFECTDOJO_URL"],
      ["token", "DEFECTDOJO_TOKEN"],
    ])("say DefectDojo is not configured without the %s, and read nothing from the cluster", async (_, variable) => {
      vi.stubEnv(variable, "");
      vi.mocked(K8sClient).mockClear();

      await expect(getCodebases()).resolves.toEqual({ state: "notConfigured" });
      expect(K8sClient).not.toHaveBeenCalled();
    });

    it("list the Codebases without scans when the tenant has no CI test", async () => {
      givenDefectDojo({ tests: [] });

      await expect(getCodebases()).resolves.toEqual({
        state: "data",
        codebases: [{ codebase: DEMO_CODEBASE, known: true, defaultBranch: "main", scans: [] }],
      });
    });

    it("say no scan data when there is no project at all: no CI test of the tenant and no Codebase", async () => {
      givenDefectDojo({ tests: [] });
      givenCluster([]);

      await expect(getCodebases()).resolves.toEqual({ state: "noScanData" });
    });

    it("say DefectDojo is unreachable, and ask it again on the next call: an outage is not kept", async () => {
      givenDefectDojo({ outage: "unreachable", outageOn: ["getSeverityCounts"] });
      await expect(getCodebases()).resolves.toEqual({ state: "unreachable" });

      givenDefectDojo();
      await expect(getCodebases()).resolves.toMatchObject({ state: "data" });
    });
  });
});
