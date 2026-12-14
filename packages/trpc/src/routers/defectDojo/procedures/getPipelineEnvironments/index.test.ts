import {
  TRIAGED_RUNTIME_SCAN_LIMIT,
  k8sStageConfig,
  type PipelineEnvironments,
  type PipelineEnvironmentsInput,
} from "@my-project/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMockedContext } from "../../../../__mocks__/context.js";
import { K8sClient } from "../../../../clients/k8s/index.js";
import { createCaller } from "../../../index.js";
import type { DefectDojoTest } from "../../../../clients/defectDojo/index.js";
import {
  DEMO_NAMESPACE,
  countsOf,
  createFakeDefectDojo,
  findingsOptions,
  givenCluster,
  makeApplication,
  makeFindingsOf,
  makeNamespaceProduct,
  makeProductRuntimeTest,
  makeStage,
  makeTest,
  spyOnReads,
  TRIVY,
  type FakeDefectDojo,
  type FakeDefectDojoOptions,
} from "../../__fixtures__/testDoubles.js";

const doubles = vi.hoisted(() => ({ defectDojo: null as FakeDefectDojo | null }));

vi.mock("../../../../clients/defectDojo/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../clients/defectDojo/index.js")>()),
  createDefectDojoClient: () => doubles.defectDojo,
}));

vi.mock("../../../../clients/k8s/index.js", () => ({ K8sClient: vi.fn() }));

function givenDefectDojo(options: FakeDefectDojoOptions = {}): FakeDefectDojo {
  doubles.defectDojo = createFakeDefectDojo(options);
  return doubles.defectDojo;
}

const DEV = makeNamespaceProduct(4, "in-cluster", "demo-dev");
const QA = makeNamespaceProduct(5, "in-cluster", "demo-qa");
const PROD = makeNamespaceProduct(6, "remote-cluster", "demo-prod");

const DEV_STAGE = makeStage({ name: "dev", namespace: "demo-dev", order: 0 });
const QA_STAGE = makeStage({ name: "qa", namespace: "demo-qa", order: 1 });
const PROD_STAGE = makeStage({ name: "prod", clusterName: "remote-cluster", namespace: "demo-prod", order: 2 });
const STAGES = [DEV_STAGE, QA_STAGE, PROD_STAGE];

function givenTests(findingsByTest: [DefectDojoTest, Parameters<typeof makeFindingsOf>[1]][]): FakeDefectDojo {
  return givenDefectDojo(findingsOptions(findingsByTest));
}

const UPLOAD = "2026-11-23T10:00:00Z";

describe("defectDojo.getPipelineEnvironments", () => {
  let mockContext: ReturnType<typeof createMockedContext>;

  async function getEnvironments(input: Partial<PipelineEnvironmentsInput> = {}): Promise<PipelineEnvironments> {
    return createCaller(mockContext).defectDojo.getPipelineEnvironments({
      namespace: DEMO_NAMESPACE,
      cdPipeline: "demo",
      ...input,
    });
  }

  async function getData(input: Partial<PipelineEnvironmentsInput> = {}) {
    const result = await getEnvironments(input);
    if (result.state !== "data") {
      throw new Error(`Expected data, got ${result.state}`);
    }
    return result.environments;
  }

  beforeEach(() => {
    mockContext = createMockedContext();
    vi.stubEnv("DEFECTDOJO_URL", "http://defectdojo.example.test");
    vi.stubEnv("DEFECTDOJO_TOKEN", "service-token");
    givenCluster(STAGES);
    givenDefectDojo();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    doubles.defectDojo = null;
  });

  it("counts the namespace product of each Environment, the exposed secrets apart, in the Environments order", async () => {
    givenCluster([PROD_STAGE, QA_STAGE, DEV_STAGE]);
    givenTests([
      [makeProductRuntimeTest(DEV, { id: 10 }), ["Critical", "High", "High"]],
      [makeProductRuntimeTest(DEV, { id: 11, reportKind: "exposedsecretreport" }), ["High"]],
      [makeProductRuntimeTest(QA, { id: 20 }), ["Low"]],
      [makeProductRuntimeTest(PROD, { id: 30 }), ["Medium"]],
    ]);

    expect(await getEnvironments()).toEqual({
      state: "data",
      environments: [
        {
          stage: "dev",
          runtime: {
            state: "data",
            url: DEV.url,
            vulnerabilities: countsOf({ Critical: 1, High: 2 }),
            secrets: countsOf({ High: 1 }),
            secretsTruncated: false,
            secretsScanned: true,
            lastUpload: UPLOAD,
          },
        },
        {
          stage: "qa",
          runtime: {
            state: "data",
            url: QA.url,
            vulnerabilities: countsOf({ Low: 1 }),
            secrets: countsOf({}),
            secretsTruncated: false,
            secretsScanned: false,
            lastUpload: UPLOAD,
          },
        },
        {
          stage: "prod",
          runtime: {
            state: "data",
            url: PROD.url,
            vulnerabilities: countsOf({ Medium: 1 }),
            secrets: countsOf({}),
            secretsTruncated: false,
            secretsScanned: false,
            lastUpload: UPLOAD,
          },
        },
      ],
    });
  });

  it.each([
    ["URL", "DEFECTDOJO_URL"],
    ["token", "DEFECTDOJO_TOKEN"],
  ])("is not configured without the DefectDojo %s, and reads nothing from the cluster", async (_, variable) => {
    vi.stubEnv(variable, "");
    // The mocked context built a client of its own.
    vi.mocked(K8sClient).mockClear();

    expect(await getEnvironments()).toEqual({ state: "notConfigured" });
    expect(K8sClient).not.toHaveBeenCalled();
  });

  describe("an Environment", () => {
    it("has no scan data when the security operator has reported no runtime test of its namespace", async () => {
      givenTests([[makeProductRuntimeTest(DEV, { id: 10 }), ["High"]]]);

      expect((await getData()).map(({ stage, runtime }) => [stage, runtime.state])).toEqual([
        ["dev", "data"],
        ["qa", "noScanData"],
        ["prod", "noScanData"],
      ]);
    });

    it("is clean when the open tests of its namespace hold no active finding", async () => {
      givenTests([
        [makeProductRuntimeTest(QA, { id: 20, updated: "2026-11-24T08:00:00Z" }), []],
        [makeProductRuntimeTest(QA, { id: 21, reportKind: "exposedsecretreport" }), []],
      ]);

      const [, qa] = await getData();

      expect(qa).toEqual({
        stage: "qa",
        runtime: { state: "clean", url: QA.url, lastUpload: "2026-11-24T08:00:00Z", secretsScanned: true },
      });
    });

    it("is not running when every runtime test of its namespace is closed, and reads no count for it", async () => {
      const defectDojo = givenTests([[makeProductRuntimeTest(QA, { id: 20, buildId: "" }), ["High"]]]);
      const countsRead = vi.spyOn(defectDojo, "getSeverityCounts");
      const listsRead = vi.spyOn(defectDojo, "listFindings");

      const [, qa] = await getData();

      expect(qa.runtime).toEqual({ state: "notRunning", url: QA.url });
      expect(countsRead).not.toHaveBeenCalled();
      expect(listsRead).not.toHaveBeenCalled();
    });

    it("counts runtime tests only: a CI scan that carries the namespace tags adds no product", async () => {
      const ciScan = makeTest({ id: 50, scanType: TRIVY, tags: ["k8s-cluster:in-cluster", "k8s-namespace:demo-dev"] });
      givenTests([
        [makeProductRuntimeTest(DEV, { id: 10 }), ["Low"]],
        [ciScan, ["Critical", "Critical", "Critical"]],
      ]);

      const [dev] = await getData();

      expect(dev.runtime).toMatchObject({ state: "data", vulnerabilities: countsOf({ Low: 1 }) });
    });

    it("reads a Stage on a remote cluster by the cluster tag in lower case", async () => {
      givenCluster([makeStage({ name: "prod", clusterName: "Remote-Cluster", namespace: "demo-prod" })]);
      givenTests([[makeProductRuntimeTest(PROD, { id: 30 }), ["High"]]]);

      expect(await getData()).toEqual([
        { stage: "prod", runtime: expect.objectContaining({ state: "data", vulnerabilities: countsOf({ High: 1 }) }) },
      ]);
    });

    it("gives two Stages of one cluster and namespace the same runtime, read once", async () => {
      givenCluster([DEV_STAGE, makeStage({ name: "shadow", namespace: "demo-dev", order: 3 })]);
      const defectDojo = givenTests([[makeProductRuntimeTest(DEV, { id: 10 }), ["High"]]]);
      const testsRead = vi.spyOn(defectDojo, "listTests");
      const countsRead = vi.spyOn(defectDojo, "getSeverityCounts");

      const [dev, shadow] = await getData();

      expect(shadow).toEqual({ stage: "shadow", runtime: dev.runtime });
      expect(testsRead).toHaveBeenCalledTimes(1);
      expect(countsRead).toHaveBeenCalledTimes(1);
    });

    it("reads an Environment by its Stage namespace when that namespace is not named after the Deployment and the Environment", async () => {
      const namespace = "team-sandbox";
      const product = makeNamespaceProduct(8, "in-cluster", namespace);
      givenCluster([makeStage({ namespace }), makeApplication()]);
      const defectDojo = givenTests([
        [makeProductRuntimeTest(product, { id: 10 }), ["High"]],
        [makeProductRuntimeTest(product, { id: 11, reportKind: "exposedsecretreport" }), ["Low"]],
        // The namespace the names would build holds findings of its own: they are not the Environment's.
        [makeProductRuntimeTest(DEV, { id: 12 }), ["Critical"]],
      ]);
      const listTests = vi.spyOn(defectDojo, "listTests");

      expect(await getData()).toEqual([
        {
          stage: "dev",
          runtime: expect.objectContaining({
            state: "data",
            url: product.url,
            vulnerabilities: countsOf({ High: 1 }),
            secrets: countsOf({ Low: 1 }),
          }),
        },
      ]);
      expect(listTests).toHaveBeenCalledWith({ tags: ["k8s-cluster:in-cluster", `k8s-namespace:${namespace}`] });
    });
  });

  describe("the exposed secrets", () => {
    it("come from one list for every namespace of the pipeline, each Environment taking its own", async () => {
      const defectDojo = givenTests([
        [makeProductRuntimeTest(DEV, { id: 10 }), ["Low"]],
        [makeProductRuntimeTest(DEV, { id: 11, reportKind: "exposedsecretreport" }), ["High"]],
        [makeProductRuntimeTest(QA, { id: 20 }), ["Medium"]],
        [makeProductRuntimeTest(QA, { id: 21, reportKind: "exposedsecretreport" }), ["Critical", "Critical"]],
      ]);
      const listsRead = vi.spyOn(defectDojo, "listFindings");

      const [dev, qa] = await getData();

      expect(dev.runtime).toMatchObject({ vulnerabilities: countsOf({ Low: 1 }), secrets: countsOf({ High: 1 }) });
      expect(qa.runtime).toMatchObject({
        vulnerabilities: countsOf({ Medium: 1 }),
        secrets: countsOf({ Critical: 2 }),
      });
      expect(listsRead).toHaveBeenCalledTimes(1);
    });

    it("leave out a namespace outside the pipeline on the same cluster, however many it has", async () => {
      const other = makeNamespaceProduct(8, "in-cluster", "demo-other");
      givenTests([
        [makeProductRuntimeTest(DEV, { id: 10 }), ["Low"]],
        [makeProductRuntimeTest(DEV, { id: 11, reportKind: "exposedsecretreport" }), ["High"]],
        [
          makeProductRuntimeTest(other, { id: 80, reportKind: "exposedsecretreport" }),
          Array.from({ length: TRIAGED_RUNTIME_SCAN_LIMIT + 1 }, () => "Critical" as const),
        ],
      ]);

      const [dev] = await getData();

      expect(dev.runtime).toMatchObject({ secrets: countsOf({ High: 1 }), secretsTruncated: false });
    });

    it("leave out the same namespace on another cluster by its product", async () => {
      const remoteDev = makeNamespaceProduct(9, "remote-cluster", "demo-dev");
      givenTests([
        [makeProductRuntimeTest(DEV, { id: 10 }), ["Low"]],
        [makeProductRuntimeTest(DEV, { id: 11, reportKind: "exposedsecretreport" }), ["High"]],
        [makeProductRuntimeTest(remoteDev, { id: 90, reportKind: "exposedsecretreport" }), ["Critical"]],
      ]);

      const [dev] = await getData();

      expect(dev.runtime).toMatchObject({ vulnerabilities: countsOf({ Low: 1 }), secrets: countsOf({ High: 1 }) });
    });

    it("are not read when no namespace has an open ExposedSecretReport test", async () => {
      const defectDojo = givenTests([
        [makeProductRuntimeTest(DEV, { id: 10 }), ["Low"]],
        [makeProductRuntimeTest(DEV, { id: 11, reportKind: "exposedsecretreport", buildId: "" }), ["High"]],
      ]);
      const listsRead = vi.spyOn(defectDojo, "listFindings");

      await getData();

      expect(listsRead).not.toHaveBeenCalled();
    });

    it("flags an Environment as scanned only when its own namespace has an open ExposedSecretReport test", async () => {
      givenTests([
        [makeProductRuntimeTest(DEV, { id: 10 }), ["Low"]],
        [makeProductRuntimeTest(DEV, { id: 11, reportKind: "exposedsecretreport" }), []],
        [makeProductRuntimeTest(QA, { id: 20 }), ["Medium"]],
        [makeProductRuntimeTest(PROD, { id: 30 }), []],
        [makeProductRuntimeTest(PROD, { id: 31, reportKind: "exposedsecretreport", buildId: "" }), []],
      ]);

      const [dev, qa, prod] = await getData();

      // Dev has a scan that found nothing: its secrets are 0. Qa has none, and prod only a closed one.
      expect(dev.runtime).toMatchObject({ state: "data", secrets: countsOf({}), secretsScanned: true });
      expect(qa.runtime).toMatchObject({ state: "data", secretsScanned: false });
      expect(prod.runtime).toMatchObject({ state: "clean", secretsScanned: false });
    });

    it("say the list is cut for the Environments that read it", async () => {
      givenTests([
        [makeProductRuntimeTest(DEV, { id: 10 }), ["Low"]],
        [
          makeProductRuntimeTest(DEV, { id: 11, reportKind: "exposedsecretreport" }),
          Array.from({ length: TRIAGED_RUNTIME_SCAN_LIMIT + 1 }, () => "High" as const),
        ],
        [makeProductRuntimeTest(QA, { id: 20 }), ["Medium"]],
      ]);

      const [dev, qa] = await getData();

      expect(dev.runtime).toMatchObject({
        vulnerabilities: countsOf({ High: 1, Low: 1 }),
        secrets: countsOf({ High: TRIAGED_RUNTIME_SCAN_LIMIT }),
        secretsTruncated: true,
      });
      expect(qa.runtime).toMatchObject({ secretsTruncated: false });
    });
  });

  describe("the Stages", () => {
    it("are those the CDPipeline page lists: its label, in its namespace", async () => {
      givenCluster([
        DEV_STAGE,
        makeStage({ cdPipeline: "other", name: "dev", namespace: "other-dev" }),
        makeStage({ name: "unlabelled", namespace: "demo-unlabelled", labelled: false }),
        makeStage({ name: "elsewhere", namespace: "demo-elsewhere", platformNamespace: "other-tenant" }),
      ]);

      expect((await getData()).map(({ stage }) => stage)).toEqual(["dev"]);
    });

    it("leave out a Stage object that does not parse", async () => {
      const broken = makeStage({ name: "broken", namespace: "demo-broken" });
      givenCluster([DEV_STAGE, { ...broken, spec: { ...broken.spec, namespace: undefined } }]);

      expect((await getData()).map(({ stage }) => stage)).toEqual(["dev"]);
    });

    it("none: no Environment and no DefectDojo request", async () => {
      givenCluster([]);
      const defectDojo = givenTests([[makeProductRuntimeTest(DEV, { id: 10 }), ["High"]]]);
      const reads = spyOnReads(defectDojo);

      expect(await getEnvironments()).toEqual({ state: "data", environments: [] });
      reads.forEach((read) => expect(read).not.toHaveBeenCalled());
    });

    it.each([
      ["FORBIDDEN", "the user may not list them", { forbidden: [k8sStageConfig] }],
      ["NOT_FOUND", "the cluster does not serve their type", { notServed: [k8sStageConfig] }],
    ])("reject with %s when %s, before DefectDojo is asked", async (code, _, options) => {
      givenCluster([DEV_STAGE], options);
      const testsRead = vi.spyOn(givenTests([[makeProductRuntimeTest(DEV, { id: 10 }), ["High"]]]), "listTests");

      await expect(getEnvironments()).rejects.toMatchObject({ code });
      expect(testsRead).not.toHaveBeenCalled();
    });
  });

  describe("DefectDojo", () => {
    it.each([
      ["unreachable", "listTests"],
      ["unreachable", "getSeverityCounts"],
      ["unreachable", "listFindings"],
      ["notConfigured", "getSeverityCounts"],
    ] as const)("is %s when %s is: no partial data", async (outage, call) => {
      givenDefectDojo({
        tests: [
          makeProductRuntimeTest(DEV, { id: 10 }),
          makeProductRuntimeTest(DEV, { id: 11, reportKind: "exposedsecretreport" }),
          makeProductRuntimeTest(QA, { id: 20 }),
        ],
        outage,
        outageOn: [call],
      });

      expect(await getEnvironments()).toEqual({ state: outage });
    });

    it("costs a tests list and a count per Stage, and one list of the secrets that fit a page", async () => {
      const defectDojo = givenTests([
        [makeProductRuntimeTest(DEV, { id: 10 }), ["High"]],
        [makeProductRuntimeTest(DEV, { id: 11, reportKind: "exposedsecretreport" }), ["High"]],
        [makeProductRuntimeTest(QA, { id: 20 }), ["Low"]],
        [makeProductRuntimeTest(QA, { id: 21, reportKind: "exposedsecretreport" }), ["Low"]],
        [makeProductRuntimeTest(PROD, { id: 30 }), ["Medium"]],
      ]);
      const reads = spyOnReads(defectDojo);

      await getData();

      expect(reads.reduce((total, read) => total + read.mock.calls.length, 0)).toBeLessThanOrEqual(
        2 * STAGES.length + 1
      );
    });

    it("is asked for the count of each Environment on every load: no count is kept", async () => {
      const defectDojo = givenTests([
        [makeProductRuntimeTest(DEV, { id: 10 }), ["High"]],
        [makeProductRuntimeTest(QA, { id: 20 }), ["Low"]],
      ]);
      const counts = vi.spyOn(defectDojo, "getSeverityCounts");

      await getData();
      await getData();

      expect(counts.mock.calls.map(([scope]) => scope)).toEqual([
        { productIds: [DEV.id] },
        { productIds: [QA.id] },
        { productIds: [DEV.id] },
        { productIds: [QA.id] },
      ]);
    });

    it("gives each Environment the runtime its Stage page shows", async () => {
      givenTests([
        [makeProductRuntimeTest(DEV, { id: 10 }), ["Critical", "Low"]],
        [makeProductRuntimeTest(DEV, { id: 11, reportKind: "exposedsecretreport" }), ["High"]],
        [
          makeProductRuntimeTest(DEV, { id: 12, workload: "deployment.old", container: "old", buildId: "" }),
          ["Critical"],
        ],
        [makeProductRuntimeTest(QA, { id: 20, buildId: "" }), ["High"]],
        [makeProductRuntimeTest(PROD, { id: 30 }), []],
      ]);

      const environments = await getData();

      for (const { stage, runtime } of environments) {
        const summary = await createCaller(mockContext).defectDojo.getEnvironmentSummary({
          namespace: DEMO_NAMESPACE,
          cdPipeline: "demo",
          stage,
        });
        expect(summary.state === "data" ? summary.runtime : summary).toEqual(runtime);
      }
    });
  });
});
