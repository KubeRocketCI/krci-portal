import {
  TRIAGED_RUNTIME_SCAN_LIMIT,
  type DefectDojoSeverity,
  type SecurityOverview,
  type SecurityOverviewInput,
} from "@my-project/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockedContext } from "../../../../__mocks__/context.js";
import type { DefectDojoTest } from "../../../../clients/defectDojo/index.js";
import { K8sClient } from "../../../../clients/k8s/index.js";
import { createCaller } from "../../../index.js";
import {
  DEMO_NAMESPACE,
  createFakeDefectDojo,
  findingOf,
  givenCluster,
  makeFindingsOf,
  makeNamespaceProduct,
  makeProductRuntimeTest,
  makeStage,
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

/** The DefectDojo requests a cold load of the Runtime part may make on the testbed. */
const RUNTIME_REQUEST_BUDGET = 11;

const DEV = makeNamespaceProduct(4, "in-cluster", "demo-dev", [
  "app.edp.epam.com/tenant:krci",
  "k8s-cluster:in-cluster",
  "k8s-namespace:demo-dev",
]);
const ARGOCD = makeNamespaceProduct(1, "in-cluster", "argocd");

const DEV_VULNERABILITIES = makeProductRuntimeTest(DEV, { id: 10 });
const DEV_SECRETS = makeProductRuntimeTest(DEV, { id: 11, reportKind: "exposedsecretreport" });

function givenDefectDojo(options: FakeDefectDojoOptions = {}): FakeDefectDojo {
  doubles.defectDojo = createFakeDefectDojo({
    products: [ARGOCD, DEV],
    tests: [DEV_VULNERABILITIES, DEV_SECRETS],
    findings: {
      10: makeFindingsOf(DEV_VULNERABILITIES, ["Critical", "High", "High", "Low"]),
      11: makeFindingsOf(DEV_SECRETS, ["High"]),
    },
    ...options,
  });
  return doubles.defectDojo;
}

describe("defectDojo.getSecurityOverview", () => {
  let mockContext: ReturnType<typeof createMockedContext>;

  async function getOverview(input: Partial<SecurityOverviewInput> = {}): Promise<SecurityOverview> {
    return createCaller(mockContext).defectDojo.getSecurityOverview({ namespace: DEMO_NAMESPACE, ...input });
  }

  async function getData(input: Partial<SecurityOverviewInput> = {}) {
    const result = await getOverview(input);
    if (result.state !== "data") {
      throw new Error(`Expected data, got ${result.state}`);
    }
    return result;
  }

  beforeEach(() => {
    mockContext = createMockedContext();
    vi.stubEnv("DEFECTDOJO_URL", "http://defectdojo.example.test");
    vi.stubEnv("DEFECTDOJO_TOKEN", "service-token");
    givenCluster([makeStage({ name: "dev", namespace: "demo-dev" })]);
    givenDefectDojo();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    clearSecurityOverviewCache();
    doubles.defectDojo = null;
  });

  describe("the counts of a namespace", () => {
    it("are the active findings of its namespace product by severity, the exposed secrets counted apart", async () => {
      const { namespaces } = await getData();

      expect(namespaces.find((row) => row.namespace === "demo-dev")?.product).toEqual({
        url: DEV.url,
        vulnerabilities: { Critical: 1, High: 2, Medium: 0, Low: 1, Info: 0 },
        secrets: { Critical: 0, High: 1, Medium: 0, Low: 0, Info: 0 },
        lastUpload: "2026-11-23T10:00:00Z",
        notRunning: false,
        secretsScanned: true,
      });
    });

    it("are none for a Stage namespace without a namespace product: no scan data, not zero", async () => {
      givenCluster([
        makeStage({ name: "dev", namespace: "demo-dev" }),
        makeStage({ name: "prod", clusterName: "remote-cluster", namespace: "demo-prod", order: 1 }),
      ]);

      const { namespaces } = await getData();

      expect(namespaces.find((row) => row.namespace === "demo-prod")).toEqual({
        cluster: "remote-cluster",
        namespace: "demo-prod",
        environment: { cdPipeline: "demo", stage: "prod" },
        managed: false,
        product: null,
      });
    });
  });

  describe("the runtime of a namespace product", () => {
    it("says when its open tests last uploaded, whether it runs, and whether it has an exposed-secrets scan", async () => {
      const KRCI = makeNamespaceProduct(3, "in-cluster", "krci");
      const QA = makeNamespaceProduct(5, "in-cluster", "demo-qa");
      givenDefectDojo({
        products: [ARGOCD, KRCI, DEV, QA],
        tests: [
          DEV_VULNERABILITIES,
          DEV_SECRETS,
          makeProductRuntimeTest(DEV, { id: 12, workload: "deployment.web", updated: "2026-11-24T08:00:00Z" }),
          makeProductRuntimeTest(DEV, {
            id: 13,
            workload: "deployment.old",
            buildId: "",
            updated: "2026-11-25T08:00:00Z",
          }),
          makeProductRuntimeTest(QA, { id: 20, buildId: "" }),
          makeProductRuntimeTest(QA, { id: 21, reportKind: "exposedsecretreport", buildId: "" }),
          makeProductRuntimeTest(ARGOCD, { id: 30, updated: "2026-11-22T08:00:00Z" }),
        ],
      });

      const { namespaces } = await getData();
      const runtimeOf = (namespace: string) => {
        const product = namespaces.find((row) => row.namespace === namespace)?.product;
        return (
          product && {
            lastUpload: product.lastUpload,
            notRunning: product.notRunning,
            secretsScanned: product.secretsScanned,
          }
        );
      };

      // The newest open test of demo-dev is of Nov 24: a closed test of Nov 25 is not counted.
      expect(runtimeOf("demo-dev")).toEqual({
        lastUpload: "2026-11-24T08:00:00Z",
        notRunning: false,
        secretsScanned: true,
      });
      expect(runtimeOf("demo-qa")).toEqual({ lastUpload: null, notRunning: true, secretsScanned: false });
      expect(runtimeOf("argocd")).toEqual({
        lastUpload: "2026-11-22T08:00:00Z",
        notRunning: false,
        secretsScanned: false,
      });
      // A product without a runtime test neither runs nor is stopped: the page shows no scan data for it.
      expect(runtimeOf("krci")).toEqual({ lastUpload: null, notRunning: false, secretsScanned: false });
    });

    it("is the product whose namespace runs, of two products that carry the tags of one place", async () => {
      const STALE = makeNamespaceProduct(9, "in-cluster", "demo-dev");
      givenDefectDojo({
        products: [ARGOCD, DEV, STALE],
        tests: [
          DEV_VULNERABILITIES,
          DEV_SECRETS,
          makeProductRuntimeTest(STALE, { id: 40, buildId: "", updated: "2026-11-25T08:00:00Z" }),
        ],
      });

      const { namespaces } = await getData();

      expect(namespaces.filter((row) => row.namespace === "demo-dev").map((row) => row.product?.url)).toEqual([
        DEV.url,
      ]);
    });
  });

  describe("the product of a place", () => {
    it("is the one with the newer open test, of two that run: a newer closed test does not count", async () => {
      const OTHER = makeNamespaceProduct(9, "in-cluster", "demo-dev");
      givenDefectDojo({
        products: [ARGOCD, DEV, OTHER],
        tests: [
          makeProductRuntimeTest(DEV, { id: 10, updated: "2026-11-20T08:00:00Z" }),
          makeProductRuntimeTest(DEV, { id: 12, buildId: "", updated: "2026-11-25T08:00:00Z" }),
          makeProductRuntimeTest(OTHER, { id: 40, updated: "2026-11-22T08:00:00Z" }),
        ],
      });

      const { namespaces } = await getData();

      expect(namespaces.filter((row) => row.namespace === "demo-dev").map((row) => row.product?.url)).toEqual([
        OTHER.url,
      ]);
    });
  });

  describe("the order of the namespaces", () => {
    it("is by cluster; in each, the Environments and the managed namespaces first, then the others, most severe first", async () => {
      const OTHER = makeNamespaceProduct(6, "in-cluster", "other-dev", [
        "app.edp.epam.com/tenant:other",
        "k8s-cluster:in-cluster",
        "k8s-namespace:other-dev",
      ]);
      const QA = makeNamespaceProduct(5, "in-cluster", "demo-qa", [
        "app.edp.epam.com/tenant:krci",
        "k8s-cluster:in-cluster",
        "k8s-namespace:demo-qa",
      ]);
      const EDGE = makeNamespaceProduct(9, "edge", "ingress");
      const tests = [
        makeProductRuntimeTest(ARGOCD, { id: 20 }),
        makeProductRuntimeTest(OTHER, { id: 21 }),
        makeProductRuntimeTest(QA, { id: 22 }),
        makeProductRuntimeTest(EDGE, { id: 23 }),
      ];
      givenDefectDojo({
        products: [ARGOCD, DEV, OTHER, QA, EDGE],
        tests: [DEV_VULNERABILITIES, ...tests],
        findings: {
          10: makeFindingsOf(DEV_VULNERABILITIES, ["High"]),
          20: makeFindingsOf(tests[0], ["Critical", "Critical"]),
          21: makeFindingsOf(tests[1], ["Critical", "High"]),
          22: makeFindingsOf(tests[2], ["Critical", "Critical", "Critical"]),
          23: makeFindingsOf(tests[3], ["Low"]),
        },
      });

      const { namespaces } = await getData();

      expect(namespaces.map(({ cluster, namespace, managed }) => [cluster, namespace, managed])).toEqual([
        ["edge", "ingress", false],
        ["in-cluster", "demo-qa", true],
        ["in-cluster", "demo-dev", true],
        ["in-cluster", "argocd", false],
        ["in-cluster", "other-dev", false],
      ]);
    });
  });

  describe("the reads of DefectDojo", () => {
    it("serve every caller from one read: the next caller asks DefectDojo nothing and gets its own Environments", async () => {
      const defectDojo = givenDefectDojo();
      const reads = [
        vi.spyOn(defectDojo, "listProductsWithTagText"),
        vi.spyOn(defectDojo, "listTests"),
        vi.spyOn(defectDojo, "getSeverityCounts"),
        vi.spyOn(defectDojo, "listFindings"),
      ];

      const first = await getData();
      givenCluster([]);
      mockContext = createMockedContext();
      const next = await getData();

      // One list of products, one of their runtime tests, a count per namespace product, one list of the exposed secrets.
      expect(reads.map((read) => read.mock.calls.length)).toEqual([1, 1, [ARGOCD, DEV].length, 1]);
      expect(first.namespaces.find((row) => row.namespace === "demo-dev")?.environment).toEqual({
        cdPipeline: "demo",
        stage: "dev",
      });
      expect(next.namespaces.find((row) => row.namespace === "demo-dev")?.environment).toBeNull();
      expect(next.namespaces.map((row) => row.product)).toEqual(first.namespaces.map((row) => row.product));
    });

    it("list the runtime tests of every namespace product at once, by the tags of their clusters", async () => {
      const EDGE = makeNamespaceProduct(9, "edge", "ingress");
      const listTests = vi.spyOn(givenDefectDojo({ products: [ARGOCD, DEV, EDGE] }), "listTests");

      await getData();

      expect(listTests.mock.calls).toEqual([[{ tags: [], anyTags: ["k8s-cluster:edge", "k8s-cluster:in-cluster"] }]]);
    });

    it("cost a cold read of the testbed's shape at most the budget: the products, their runtime tests, a count each, the secrets", async () => {
      const products = ["argocd", "krci", "krci-security", "krci-other-dev", "krci-demo-dev", "krci-demo-qa"]
        .map((namespace, index) => makeNamespaceProduct(index + 1, "in-cluster", namespace))
        .concat(makeNamespaceProduct(7, "remote-cluster", "krci-demo-prod"));
      const tests = products.flatMap((product) => [
        makeProductRuntimeTest(product, { id: product.id * 10 }),
        makeProductRuntimeTest(product, { id: product.id * 10 + 1, reportKind: "exposedsecretreport" }),
      ]);
      const defectDojo = givenDefectDojo({
        products,
        tests,
        findings: Object.fromEntries(tests.map((test) => [test.id, makeFindingsOf(test, ["Critical", "High"])])),
      });
      const reads = (["listProductsWithTagText", "listTests", "getSeverityCounts", "listFindings"] as const).map(
        (name) => vi.spyOn(defectDojo, name)
      );

      await getData();

      const calls = reads.map((read) => read.mock.calls.length);
      expect(calls).toEqual([1, 1, products.length, 1]);
      // A cold client also looks up the Product Type once, for the list of the secrets.
      expect(calls.reduce((sum, count) => sum + count, 1)).toBeLessThanOrEqual(RUNTIME_REQUEST_BUDGET);
    });

    it("are kept apart for each state", async () => {
      const counts = vi.spyOn(givenDefectDojo(), "getSeverityCounts");

      await getData();
      await getData({ state: "falsePositive" });

      expect(counts.mock.calls.map(([, options]) => options?.state)).toEqual([
        "active",
        "active",
        "falsePositive",
        "falsePositive",
      ]);
    });
  });

  describe("a triaged state", () => {
    it("counts the findings of that state; a secret of a closed test is no vulnerability and is not shown, as on the lists", async () => {
      const CLOSED_SECRETS = makeProductRuntimeTest(DEV, { id: 12, reportKind: "exposedsecretreport", buildId: "" });
      const falsePositive = (test: DefectDojoTest, id: number, severity: DefectDojoSeverity) =>
        findingOf(id, test.id, severity, {
          product: { id: test.product.id, url: test.product.url },
          active: false,
          falsePositive: true,
        });
      givenDefectDojo({
        tests: [DEV_VULNERABILITIES, DEV_SECRETS, CLOSED_SECRETS],
        findings: {
          10: [...makeFindingsOf(DEV_VULNERABILITIES, ["High"]), falsePositive(DEV_VULNERABILITIES, 1090, "Critical")],
          11: [falsePositive(DEV_SECRETS, 1190, "High")],
          12: [falsePositive(CLOSED_SECRETS, 1290, "Medium")],
        },
      });

      const { namespaces } = await getData({ state: "falsePositive" });

      expect(namespaces.find((row) => row.namespace === "demo-dev")?.product).toMatchObject({
        vulnerabilities: { Critical: 1, High: 0, Medium: 0, Low: 0, Info: 0 },
        secrets: { Critical: 0, High: 1, Medium: 0, Low: 0, Info: 0 },
      });
    });

    it(`reads at most ${TRIAGED_RUNTIME_SCAN_LIMIT} exposed secrets, says so, and counts the others as vulnerabilities`, async () => {
      givenDefectDojo({
        findings: {
          10: makeFindingsOf(DEV_VULNERABILITIES, ["High", "High"]),
          11: makeFindingsOf(
            DEV_SECRETS,
            Array.from({ length: TRIAGED_RUNTIME_SCAN_LIMIT + 10 }, () => "High" as const)
          ),
        },
      });

      const result = await getData();

      expect(result.secretsTruncated).toBe(true);
      expect(result.namespaces.find((row) => row.namespace === "demo-dev")?.product).toMatchObject({
        vulnerabilities: { High: 12 },
        secrets: { High: TRIAGED_RUNTIME_SCAN_LIMIT },
      });
    });

    it("rejects Mitigated: every finding of a closed runtime test is mitigated", async () => {
      await expect(
        getOverview({ state: "mitigated" } as unknown as Partial<SecurityOverviewInput>)
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });
  });

  describe("the states", () => {
    it.each([
      ["URL", "DEFECTDOJO_URL"],
      ["token", "DEFECTDOJO_TOKEN"],
    ])("say DefectDojo is not configured without the %s, and read nothing from the cluster", async (_, variable) => {
      vi.stubEnv(variable, "");
      vi.mocked(K8sClient).mockClear();

      await expect(getOverview()).resolves.toEqual({ state: "notConfigured" });
      expect(K8sClient).not.toHaveBeenCalled();
    });

    it("say no scan data when DefectDojo holds no namespace product", async () => {
      givenDefectDojo({ products: [makeNamespaceProduct(3, "in-cluster", "krci", ["k8s-cluster:in-cluster"])] });

      await expect(getOverview()).resolves.toEqual({ state: "noScanData" });
    });

    it("say DefectDojo is unreachable, and ask it again on the next call: an outage is not kept", async () => {
      givenDefectDojo({ outage: "unreachable", outageOn: ["getSeverityCounts"] });
      await expect(getOverview()).resolves.toEqual({ state: "unreachable" });

      givenDefectDojo();
      await expect(getOverview()).resolves.toMatchObject({ state: "data" });
    });
  });
});
