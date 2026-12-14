import { CODEBASE_BRANCH_PAGE_SIZE, k8sCodebaseBranchConfig, type CodebaseBranchFindings } from "@my-project/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockedContext } from "../../../../__mocks__/context.js";
import { K8sClient } from "../../../../clients/k8s/index.js";
import { createCaller } from "../../../index.js";
import type { FindingsKubeReader } from "../../kube.js";
import {
  DEMO_CLUSTER,
  DEMO_CODEBASE,
  DEMO_IMAGE,
  DEMO_NAMESPACE,
  GITLEAKS,
  GRYPE,
  SEMGREP,
  TRIVY,
  activeFindings,
  codebaseTags,
  createFakeDefectDojo,
  givenCluster,
  givenCodebaseForbidden,
  makeBranch,
  makeImageTest,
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

/** `count` other branches, `branch-00` and on: their names sort as their numbers. */
const branchNames = (count: number) =>
  Array.from({ length: count }, (_, index) => `branch-${String(index).padStart(2, "0")}`);

/** The two scans of the Code level of a branch. */
const codeScans = (branchTag: string, firstId: number) => [
  makeTest({ id: firstId, scanType: SEMGREP, branchTag }),
  makeTest({ id: firstId + 1, scanType: GITLEAKS, branchTag }),
];

describe("defectDojo.getCodebaseBranchFindings", () => {
  let mockContext: ReturnType<typeof createMockedContext>;
  const codebase = { namespace: DEMO_NAMESPACE, name: DEMO_CODEBASE };

  function getPage(level: "code" | "image", page: number): Promise<CodebaseBranchFindings> {
    return createCaller(mockContext).defectDojo.getCodebaseBranchFindings({ ...codebase, level, page });
  }

  async function getData(level: "code" | "image", page: number) {
    const result = await getPage(level, page);
    if (result.state !== "data") {
      throw new Error(`Expected data, got ${result.state}`);
    }
    return result;
  }

  /** The default branch `main` and `others` branches, each with the scans of `scansOf`. */
  function givenBranches(others: number, scansOf = codeScans, options: FakeDefectDojoOptions = {}) {
    const names = branchNames(others);
    givenCluster([...DEMO_CLUSTER, ...names.map((name) => makeBranch(name))]);
    return givenDefectDojo({
      ...options,
      tests: [
        ...scansOf("main", 1),
        ...names.flatMap((name, index) => scansOf(name, 100 + index * 10)),
        ...(options.tests ?? []),
      ],
    });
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

  describe("the pages", () => {
    it("hold the other branches by name, a page at a time, the default branch never, and say whether more follow", async () => {
      const size = CODEBASE_BRANCH_PAGE_SIZE;
      givenBranches(2 * size + 3);

      const pages = await Promise.all([0, 1, 2].map((page) => getData("code", page)));

      expect(pages.map(({ branches }) => branches.map(({ branch }) => branch))).toEqual([
        branchNames(size),
        branchNames(2 * size).slice(size),
        branchNames(2 * size + 3).slice(2 * size),
      ]);
      expect(pages.map(({ hasMore }) => hasMore)).toEqual([true, true, false]);
    });

    it("are ordered by name, by code unit, whatever order the CodebaseBranches come in", async () => {
      givenCluster([...DEMO_CLUSTER, makeBranch("release-1.0"), makeBranch("feature-a"), makeBranch("Feature-B")]);

      const { branches } = await getData("code", 0);

      expect(branches.map(({ branch }) => branch)).toEqual(["Feature-B", "feature-a", "release-1.0"]);
    });

    it("answer a page past the last one with no branch, and ask DefectDojo nothing", async () => {
      const defectDojo = givenBranches(3);
      const listTests = vi.spyOn(defectDojo, "listTests");

      await expect(getData("code", 1)).resolves.toEqual({ state: "data", branches: [], hasMore: false });
      expect(listTests).not.toHaveBeenCalled();
    });

    it("match the branch of a test as written, upper case included: the branch of a test is no tag", async () => {
      givenCluster([...DEMO_CLUSTER, makeBranch("Release-1.0")]);
      // The newer tests of another spelling would win if branches were compared without case.
      const newer = { created: "2026-11-25T10:00:00Z", updated: "2026-11-26T10:00:00Z" };
      givenDefectDojo({
        tests: [
          ...codeScans("Release-1.0", 100),
          ...codeScans("release-1.0", 200).map((test) => ({ ...test, ...newer })),
        ],
      });

      const { branches } = await getData("code", 0);

      expect(branches.map(({ branch }) => branch)).toEqual(["Release-1.0"]);
      expect(branches[0].scans.map(({ ref, testUrl }) => [ref.branch, testUrl])).toEqual([
        ["Release-1.0", "https://defectdojo.example.test/test/100"],
        ["Release-1.0", "https://defectdojo.example.test/test/101"],
      ]);
    });

    it("list every branch when no CodebaseBranch has the default branch", async () => {
      givenCluster([...DEMO_CLUSTER.filter((object) => object.kind !== "CodebaseBranch"), makeBranch("feature-a")]);

      const { branches } = await getData("code", 0);

      expect(branches.map(({ branch }) => branch)).toEqual(["feature-a"]);
    });
  });

  describe("the rows of a branch", () => {
    it("are its scans of the level, counted as the default branch's are, triaged findings included", async () => {
      givenBranches(1, codeScans, {
        findings: {
          100: [...activeFindings(100, "High", 2), makeTriagedFinding({ id: 100900, testId: 100, severity: "Low" })],
        },
      });

      const { branches } = await getData("code", 0);

      expect(branches).toEqual([
        {
          branch: "branch-00",
          scans: [
            {
              ref: { level: "code", branch: "branch-00", scanner: SEMGREP, image: null },
              ownImage: false,
              version: "",
              date: "2026-11-23T10:00:00Z",
              counts: { Critical: 0, High: 2, Medium: 0, Low: 0, Info: 0 },
              triaged: 1,
              testUrl: "https://defectdojo.example.test/test/100",
              productUrl: "https://defectdojo.example.test/asset/7",
            },
            expect.objectContaining({
              ref: { level: "code", branch: "branch-00", scanner: GITLEAKS, image: null },
              counts: { Critical: 0, High: 0, Medium: 0, Low: 0, Info: 0 },
              triaged: 0,
            }),
          ],
        },
      ]);
    });

    it("are none for a branch with no scan at the level, and the scans of another level are not counted", async () => {
      const defectDojo = givenBranches(1, codeScans, {
        tests: [makeImageTest({ id: 500, scanType: TRIVY, image: DEMO_IMAGE, branchTag: "branch-00" })],
      });
      const counts = vi.spyOn(defectDojo, "getSeverityCounts");

      const [code, image] = [await getData("code", 0), await getData("image", 0)];

      expect(code.branches[0].scans.map(({ ref }) => ref.scanner)).toEqual([SEMGREP, GITLEAKS]);
      expect(image.branches).toEqual([{ branch: "branch-00", scans: [expect.objectContaining({ ownImage: true })] }]);
      expect(counts.mock.calls.map(([scope]) => ("testId" in scope ? scope.testId : null))).toEqual([100, 101, 500]);
    });

    it("are none for a branch whose tests DefectDojo does not hold", async () => {
      givenCluster([...DEMO_CLUSTER, makeBranch("no-scans")]);

      await expect(getData("image", 0)).resolves.toEqual({
        state: "data",
        branches: [{ branch: "no-scans", scans: [] }],
        hasMore: false,
      });
    });
  });

  describe("the requests to DefectDojo", () => {
    /** Three scans of a branch: two of the own image, one of a third-party image. */
    const threeScans = (branchTag: string, firstId: number) => [
      makeImageTest({ id: firstId, scanType: TRIVY, image: DEMO_IMAGE, branchTag }),
      makeImageTest({ id: firstId + 1, scanType: GRYPE, image: DEMO_IMAGE, branchTag }),
      makeImageTest({ id: firstId + 2, scanType: TRIVY, image: "busybox", branchTag }),
    ];
    const findingsOfPage = (branches: number, withTriaged: (branch: number, scan: number) => boolean) =>
      Object.fromEntries(
        Array.from({ length: branches }, (_, branch) =>
          [0, 1, 2].map((scan) => {
            const testId = 100 + branch * 10 + scan;
            const triaged = withTriaged(branch, scan) ? [makeTriagedFinding({ id: testId * 1000 + 900, testId })] : [];
            return [testId, [...activeFindings(testId, "High", 1), ...triaged]];
          })
        ).flat()
      );

    async function costOfPage(withTriaged: (branch: number, scan: number) => boolean, asks = 1) {
      const defectDojo = givenBranches(10, threeScans, { findings: findingsOfPage(10, withTriaged) });
      const reads = spyOnReads(defectDojo);

      for (let ask = 0; ask < asks; ask += 1) {
        await getData("image", 0);
      }

      return reads.map((read) => read.mock.calls.length);
    }

    it("cost a full page of branches with three scans each at most 50 requests when a fifth of the scans have triaged findings", async () => {
      const calls = await costOfPage((branch, scan) => scan === 0 && branch < 6);

      expect(calls).toEqual([1, 30 + 6, 0]);
      expect(calls.reduce((sum, count) => sum + count, 0)).toBeLessThanOrEqual(50);
    });

    it("cost a page at most one tests read and two counts per scan, when every scan has active and triaged findings", async () => {
      const calls = await costOfPage(() => true);

      expect(calls).toEqual([1, 2 * 30, 0]);
    });

    it("count a page once for the readers who open it one after the other, and read its tests for each of them", async () => {
      const calls = await costOfPage(() => true, 2);

      expect(calls).toEqual([2, 2 * 30, 0]);
    });

    it("list neither the Applications nor the Stages: a page needs no Environment", async () => {
      givenBranches(1);
      const makeClient = vi.mocked(K8sClient).getMockImplementation();
      const listed: string[] = [];
      vi.mocked(K8sClient).mockImplementation(function (this: unknown, ...args: unknown[]) {
        const client = (makeClient as (...rest: unknown[]) => FindingsKubeReader).apply(this, args);
        return {
          ...client,
          listResource: (config, ...rest) => {
            listed.push(config.kind);
            return client.listResource(config, ...rest);
          },
        } satisfies FindingsKubeReader;
      } as never);

      await getData("code", 0);

      expect(listed.sort()).toEqual(["CodebaseBranch", "CodebaseImageStream"]);
    });

    it("read the tests of the codebase once a page, however many branches it has", async () => {
      const defectDojo = givenBranches(70);
      const listTests = vi.spyOn(defectDojo, "listTests");

      await getData("code", 3);

      expect(listTests.mock.calls).toEqual([[{ tags: codebaseTags() }]]);
    });
  });

  describe("the states", () => {
    it.each([
      ["URL", "DEFECTDOJO_URL"],
      ["token", "DEFECTDOJO_TOKEN"],
    ])("say DefectDojo is not configured without the %s", async (_, variable) => {
      vi.stubEnv(variable, "");

      await expect(getPage("code", 0)).resolves.toEqual({ state: "notConfigured" });
    });

    it.each(["unreachable", "notConfigured"] as const)("say %s when DefectDojo fails on a count", async (state) => {
      givenBranches(2, codeScans, { outage: state, outageOn: ["getSeverityCounts"] });

      await expect(getPage("code", 0)).resolves.toEqual({ state });
    });
  });

  describe("the input", () => {
    it.each([
      ["a level without branches", { level: "runtime", page: 0 }],
      ["a negative page", { level: "code", page: -1 }],
      ["a key of another procedure", { level: "code", page: 0, branch: "main" }],
    ])("refuses %s with BAD_REQUEST", async (_, rest) => {
      await expect(
        createCaller(mockContext).defectDojo.getCodebaseBranchFindings({ ...codebase, ...rest } as never)
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    it("rejects a caller who cannot read the codebase with FORBIDDEN, before it asks DefectDojo", async () => {
      givenCodebaseForbidden();
      const defectDojo = givenDefectDojo();
      const listTests = vi.spyOn(defectDojo, "listTests");

      await expect(getPage("code", 0)).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(listTests).not.toHaveBeenCalled();
    });

    it("rejects a caller who may not list the branches of the codebase with FORBIDDEN", async () => {
      givenCluster(DEMO_CLUSTER, { forbidden: [k8sCodebaseBranchConfig] });

      await expect(getPage("code", 0)).rejects.toMatchObject({ code: "FORBIDDEN" });
    });

    it("rejects a CodebaseBranch list that the API server pages with list_truncated", async () => {
      givenCluster(DEMO_CLUSTER, { truncated: [k8sCodebaseBranchConfig] });

      await expect(getPage("code", 0)).rejects.toMatchObject({
        code: "INTERNAL_SERVER_ERROR",
        cause: { reason: "list_truncated" },
      });
    });

    it("rejects a caller with no session with UNAUTHORIZED", async () => {
      mockContext.session.user = undefined;

      await expect(getPage("code", 0)).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    });
  });
});
