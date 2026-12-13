import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import {
  cdPipelineObject,
  FakeResources,
  stageObject,
  triggerTemplateObject,
} from "./__fixtures__/k8sResources.js";
import {
  createRestTestApp,
  expectInvalidInput,
  expectNoInternalText,
  forgedCursors,
  logLineOf,
  PERMISSION_ADVICE,
  type RestErrorBody,
} from "./__fixtures__/restTestApp.js";

const k8s = vi.hoisted(() => ({
  KubeConfig: {},
  getResource: vi.fn(),
  listResource: vi.fn(),
  getSelfSubjectReview: vi.fn(),
}));

vi.mock("@my-project/trpc/clients/k8s/index.js", () => ({
  K8sClient: Object.assign(
    vi.fn(function () {
      return k8s;
    }),
    { fromToken: vi.fn(() => k8s) }
  ),
}));

let app: FastifyInstance;
let cluster: FakeResources;
let logLines: string[];

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "edp");
  vi.stubEnv("DEFAULT_CLUSTER_NAME", "main");
  cluster = new FakeResources();
  cluster.install(k8s);

  ({ app, logLines } = await createRestTestApp("warn"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await app.close();
});

function list(deployment: string, query: Record<string, string> = {}) {
  return app.inject({
    method: "GET",
    url: `/rest/v1/deployments/${deployment}/environments`,
    query,
  });
}

function read(
  deployment: string,
  environment: string,
  query: Record<string, string> = {}
) {
  return app.inject({
    method: "GET",
    url: `/rest/v1/deployments/${deployment}/environments/${environment}`,
    query,
  });
}

interface EnvironmentBody {
  name: string;
  [field: string]: unknown;
}

interface ListBody {
  items: EnvironmentBody[];
  nextCursor: string | null;
}

async function page(
  deployment: string,
  query: Record<string, string> = {}
): Promise<ListBody> {
  const response = await list(deployment, query);
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as ListBody;
}

const names = (body: ListBody) => body.items.map((item) => item.name);

const MANUAL_GATE = {
  type: "manual",
  name: "manual",
  autotestProject: null,
  autotestBranch: null,
};

const DEV = {
  name: "dev",
  deployment: "demo",
  order: 0,
  cluster: "in-cluster",
  namespace: "edp-demo-dev",
  triggerType: "Manual",
  deployPipeline: "deploy",
  cleanPipeline: null,
  qualityGates: [MANUAL_GATE],
  status: "created",
  message: null,
  available: true,
  portalUrl: "http://localhost:8000/c/main/cdpipelines/edp/demo/stages/dev",
};

function addDemo() {
  cluster.add(
    cdPipelineObject({ name: "demo" }),
    stageObject({ deployment: "demo", environment: "prod", order: 2 }),
    stageObject({ deployment: "demo", environment: "dev", order: 0 }),
    stageObject({ deployment: "demo", environment: "qa", order: 1 }),
    triggerTemplateObject({ name: "deploy" }),
    triggerTemplateObject({ name: "clean" })
  );
}

const FAILED_STATUS = {
  action: "create_namespace",
  available: false,
  detailed_message: "namespace edp-demo-dev is owned by another tenant",
  last_time_updated: "2026-12-11T09:31:12Z",
  result: "error",
  status: "failed",
  username: "system",
  value: "failed",
};

describe("GET /rest/v1/deployments/:deployment/environments", () => {
  it("gives the Environments of the Deployment by the order of the Environment, with no total count", async () => {
    addDemo();

    const response = await list("demo");

    expect(response.statusCode).toBe(200);
    const body = response.json() as ListBody;
    expect(Object.keys(body).sort()).toEqual(["items", "nextCursor"]);
    expect(body.nextCursor).toBeNull();
    expect(names(body)).toEqual(["dev", "qa", "prod"]);
    expect(body.items[0]).toEqual(DEV);
  });

  it("gives the names of the `environments` field of the Deployment, in the same order, across pages", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      triggerTemplateObject({ name: "deploy" }),
      stageObject({ deployment: "demo", environment: "prod", order: 3 }),
      stageObject({ deployment: "demo", environment: "qa", order: 1 }),
      stageObject({ deployment: "demo", environment: "perf", order: 1 }),
      stageObject({ deployment: "demo", environment: "sandbox", order: -1 }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        resourceName: "demo-dev-manifest",
      }),
      stageObject({
        deployment: "demo",
        environment: "uat",
        order: 2,
        resourceName: "demo-uat-2",
      }),
      stageObject({
        deployment: "demo",
        environment: "uat",
        order: 2,
        resourceName: "demo-uat-1",
      })
    );

    const first = await page("demo", { limit: "4" });
    const second = await page("demo", {
      limit: "4",
      cursor: first.nextCursor!,
    });
    const deployment = await app.inject({
      method: "GET",
      url: "/rest/v1/deployments/demo",
    });

    expect(second.nextCursor).toBeNull();
    expect([...names(first), ...names(second)]).toEqual(
      deployment.json().environments
    );
    expect([...names(first), ...names(second)]).toEqual([
      "sandbox",
      "dev",
      "perf",
      "qa",
      "uat",
      "uat",
      "prod",
    ]);
  });

  it("gives only the Stages whose spec names the Deployment, whatever their label", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      cdPipelineObject({ name: "demo-qa" }),
      cdPipelineObject({ name: "billing" }),
      triggerTemplateObject({ name: "deploy" }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        labelDeployment: null,
      }),
      stageObject({
        deployment: "demo",
        environment: "qa",
        order: 1,
        labelDeployment: "billing",
      }),
      stageObject({
        deployment: "billing",
        environment: "dev",
        order: 0,
        labelDeployment: "demo",
      }),
      stageObject({ deployment: "demo-qa", environment: "smoke", order: 0 }),
      stageObject({
        deployment: "demo",
        environment: "other-ns",
        order: 0,
        namespace: "team-b",
      })
    );

    const body = await page("demo");

    expect(
      body.items.map(({ name, deployment }) => ({ name, deployment }))
    ).toEqual([
      { name: "dev", deployment: "demo" },
      { name: "qa", deployment: "demo" },
    ]);
  });

  it("gives the target cluster and the target namespace of the deploy, not the namespace of the Deployment", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      triggerTemplateObject({ name: "deploy" }),
      stageObject({
        deployment: "demo",
        environment: "prod",
        order: 0,
        cluster: "prod-eu",
        targetNamespace: "shop-prod",
      })
    );

    expect((await page("demo")).items[0]).toMatchObject({
      cluster: "prod-eu",
      namespace: "shop-prod",
    });
  });

  it("gives the Pipeline of the deploy TriggerTemplate and of the clean TriggerTemplate", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      triggerTemplateObject({ name: "deploy" }),
      triggerTemplateObject({
        name: "deploy-with-approve",
        pipeline: "deploy-with-promote-approval",
      }),
      triggerTemplateObject({ name: "clean" }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        cleanTemplate: "clean",
      }),
      stageObject({
        deployment: "demo",
        environment: "prod",
        order: 1,
        triggerTemplate: "deploy-with-approve",
      })
    );

    const body = await page("demo");

    expect(
      body.items.map(({ name, deployPipeline, cleanPipeline }) => ({
        name,
        deployPipeline,
        cleanPipeline,
      }))
    ).toEqual([
      { name: "dev", deployPipeline: "deploy", cleanPipeline: "clean" },
      {
        name: "prod",
        deployPipeline: "deploy-with-promote-approval",
        cleanPipeline: null,
      },
    ]);
  });

  it("gives a null pipeline for a TriggerTemplate that does not exist, that names no fixed Pipeline, or that is in another namespace", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      triggerTemplateObject({ name: "deploy-inline", pipeline: null }),
      triggerTemplateObject({
        name: "deploy-param",
        pipeline: "$(tt.params.pipelineName)",
      }),
      triggerTemplateObject({ name: "deploy-team-b", namespace: "team-b" }),
      stageObject({
        deployment: "demo",
        environment: "uat",
        order: 3,
        triggerTemplate: "deploy-param",
      }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        triggerTemplate: "deploy-gone",
        cleanTemplate: "clean-gone",
      }),
      stageObject({
        deployment: "demo",
        environment: "qa",
        order: 1,
        triggerTemplate: "deploy-inline",
      }),
      stageObject({
        deployment: "demo",
        environment: "prod",
        order: 2,
        triggerTemplate: "deploy-team-b",
      })
    );

    const response = await list("demo");

    expect(response.statusCode).toBe(200);
    expect(
      (response.json() as ListBody).items.map(
        ({ deployPipeline, cleanPipeline }) => [deployPipeline, cleanPipeline]
      )
    ).toEqual([
      [null, null],
      [null, null],
      [null, null],
      [null, null],
    ]);
  });

  it("gives a null pipeline, with no read, for a TriggerTemplate name that is not a Kubernetes name", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        triggerTemplate: "../../../api/v1/namespaces/edp/secrets/token",
        cleanTemplate: "clean?watch=1",
      })
    );

    const body = await page("demo");

    expect(body.items[0]).toMatchObject({
      deployPipeline: null,
      cleanPipeline: null,
    });
    expect(k8s.getResource.mock.calls.map(([config]) => config.kind)).toEqual([
      "CDPipeline",
    ]);
  });

  it("gives each quality gate with its type and name, and the autotest Project and Branch, in the order of the Stage", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      triggerTemplateObject({ name: "deploy" }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        qualityGates: [
          {
            autotestName: "e2e-tests",
            branchName: "release/1.4",
            qualityGateType: "autotests",
            stepName: "smoke",
          },
          {
            autotestName: null,
            branchName: null,
            qualityGateType: "manual",
            stepName: "approve",
          },
          {
            autotestName: "",
            branchName: "",
            qualityGateType: "autotests",
            stepName: "draft",
          },
        ],
      }),
      stageObject({
        deployment: "demo",
        environment: "qa",
        order: 1,
        qualityGates: [],
      })
    );

    const body = await page("demo");

    expect(body.items.map(({ qualityGates }) => qualityGates)).toEqual([
      [
        {
          type: "autotests",
          name: "smoke",
          autotestProject: "e2e-tests",
          autotestBranch: "release/1.4",
        },
        {
          type: "manual",
          name: "approve",
          autotestProject: null,
          autotestBranch: null,
        },
        {
          type: "autotests",
          name: "draft",
          autotestProject: null,
          autotestBranch: null,
        },
      ],
      [],
    ]);
  });

  it.each(["Manual", "Auto", "Auto-stable"])(
    "gives the trigger type %s as the Stage holds it",
    async (triggerType) => {
      cluster.add(
        cdPipelineObject({ name: "demo" }),
        triggerTemplateObject({ name: "deploy" }),
        stageObject({
          deployment: "demo",
          environment: "dev",
          order: 0,
          triggerType,
        })
      );

      expect((await page("demo")).items[0].triggerType).toBe(triggerType);
    }
  );

  it("gives an Environment just after create, with no status, as a valid object that is not available, in the list and the read", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      triggerTemplateObject({ name: "deploy" }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        status: null,
      })
    );
    const expected = {
      ...DEV,
      status: null,
      message: null,
      available: false,
    };

    const listed = await page("demo");
    const response = await read("demo", "dev");

    expect(listed.items).toEqual([expected]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(expected);
  });

  it("gives the detailed message of a failed Environment", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      triggerTemplateObject({ name: "deploy" }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        status: FAILED_STATUS,
      })
    );

    expect((await page("demo")).items).toEqual([
      {
        ...DEV,
        status: "failed",
        message: "namespace edp-demo-dev is owned by another tenant",
        available: false,
      },
    ]);
  });

  it("gives null for a field that the Stage holds as an empty text", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      triggerTemplateObject({ name: "deploy" }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        cluster: "",
        targetNamespace: "",
        triggerTemplate: "",
        cleanTemplate: "",
        status: { ...FAILED_STATUS, detailed_message: "", status: "" },
      })
    );

    expect((await page("demo")).items).toEqual([
      {
        ...DEV,
        cluster: null,
        namespace: null,
        deployPipeline: null,
        cleanPipeline: null,
        status: null,
        message: null,
        available: false,
      },
    ]);
  });

  it("leaves out a Stage with no spec, which the API server admits, in the list and the read", async () => {
    addDemo();
    cluster.add({
      apiVersion: "v2.edp.epam.com/v1",
      kind: "Stage",
      metadata: { name: "demo-draft", namespace: "edp" },
    });

    const listed = await page("demo");
    const response = await read("demo", "dev");

    expect(names(listed)).toEqual(["dev", "qa", "prod"]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(DEV);
  });

  it("gives 200 with an empty list for a Deployment with no Environment", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      cdPipelineObject({ name: "billing" }),
      stageObject({ deployment: "billing", environment: "dev", order: 0 }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        namespace: "team-b",
      })
    );

    const response = await list("demo");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [], nextCursor: null });
  });

  it("reads the Deployment and its Environments in the namespace of the query", async () => {
    addDemo();
    cluster.add(
      cdPipelineObject({ name: "demo", namespace: "team-b" }),
      triggerTemplateObject({ name: "deploy", namespace: "team-b" }),
      stageObject({
        deployment: "demo",
        environment: "uat",
        order: 0,
        namespace: "team-b",
      })
    );

    const body = await page("demo", { namespace: "team-b" });

    expect(body.items).toEqual([
      {
        ...DEV,
        name: "uat",
        namespace: "edp-demo-uat",
        portalUrl:
          "http://localhost:8000/c/main/cdpipelines/team-b/demo/stages/uat",
      },
    ]);
  });

  it("gives a null portalUrl when the Portal has no cluster name", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAME", "");
    addDemo();

    expect((await page("demo")).items[0]).toEqual({ ...DEV, portalUrl: null });
  });

  it("gives a null portalUrl for a Stage whose resource name is not `<deployment>-<name>`", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      triggerTemplateObject({ name: "deploy" }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        resourceName: "demo-dev-manifest",
      })
    );

    expect((await page("demo")).items).toEqual([
      { ...DEV, namespace: "edp-demo-dev-manifest", portalUrl: null },
    ]);
  });

  it("reads the CDPipeline, the Stages of the namespace with no label selector, and each TriggerTemplate of the page one time", async () => {
    addDemo();
    cluster.add(
      stageObject({
        deployment: "demo",
        environment: "perf",
        order: 3,
        cleanTemplate: "clean",
      }),
      stageObject({
        deployment: "demo",
        environment: "uat",
        order: 4,
        cleanTemplate: "clean",
      })
    );

    await page("demo");

    expect(
      k8s.getResource.mock.calls
        .map(
          ([config, name, namespace]) => `${config.kind} ${name} ${namespace}`
        )
        .sort()
    ).toEqual([
      "CDPipeline demo edp",
      "TriggerTemplate clean edp",
      "TriggerTemplate deploy edp",
    ]);
    expect(
      k8s.listResource.mock.calls.map(([config, namespace, selector]) => [
        config.kind,
        namespace,
        selector ?? "",
      ])
    ).toEqual([["Stage", "edp", ""]]);
  });

  it("reads no TriggerTemplate for a page with no Environment", async () => {
    cluster.add(cdPipelineObject({ name: "demo" }));

    await page("demo");

    expect(k8s.getResource.mock.calls.map(([config]) => config.kind)).toEqual([
      "CDPipeline",
    ]);
  });

  it("gives the Pipeline of each of 40 TriggerTemplates of a page, with one read for each TriggerTemplate", async () => {
    const templates = Array.from(
      { length: 40 },
      (_, i) => `deploy-${String(i).padStart(2, "0")}`
    );
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      ...templates.flatMap((name, order) => [
        triggerTemplateObject({ name, pipeline: `pipeline-${name}` }),
        stageObject({
          deployment: "demo",
          environment: `env-${name}`,
          order,
          triggerTemplate: name,
        }),
        stageObject({
          deployment: "demo",
          environment: `env-${name}-b`,
          order: order + 100,
          triggerTemplate: name,
        }),
      ])
    );

    const body = await page("demo", { limit: "100" });

    expect(body.items.map(({ deployPipeline }) => deployPipeline)).toEqual([
      ...templates.map((name) => `pipeline-${name}`),
      ...templates.map((name) => `pipeline-${name}`),
    ]);
    expect(
      k8s.getResource.mock.calls
        .filter(([config]) => config.kind === "TriggerTemplate")
        .map(([, name]) => name)
        .sort()
    ).toEqual(templates);
  });
});

function addEnvironments(count: number): string[] {
  const environmentNames = Array.from(
    { length: count },
    (_, i) => `env-${String(i + 1).padStart(3, "0")}`
  );
  cluster.add(
    cdPipelineObject({ name: "demo" }),
    triggerTemplateObject({ name: "deploy" }),
    ...environmentNames.map((environment, order) =>
      stageObject({ deployment: "demo", environment, order })
    )
  );
  return environmentNames;
}

describe("GET /rest/v1/deployments/:deployment/environments: pages", () => {
  it("gives 50 Environments and a cursor with no limit", async () => {
    const all = addEnvironments(51);

    const body = await page("demo");

    expect(names(body)).toEqual(all.slice(0, 50));
    expect(body.nextCursor).toEqual(expect.any(String));
  });

  it("gives 100 Environments with the largest limit", async () => {
    const all = addEnvironments(101);

    const body = await page("demo", { limit: "100" });

    expect(names(body)).toEqual(all.slice(0, 100));
    expect(body.nextCursor).toEqual(expect.any(String));
  });

  it("gives no cursor when the last Environment is the last item of the page", async () => {
    addEnvironments(4);

    const first = await page("demo", { limit: "2" });
    const second = await page("demo", {
      limit: "2",
      cursor: first.nextCursor!,
    });

    expect(names(first)).toEqual(["env-001", "env-002"]);
    expect(names(second)).toEqual(["env-003", "env-004"]);
    expect(second.nextCursor).toBeNull();
  });

  it("gives each of 205 Environments one time, by order, on three pages", async () => {
    const all = addEnvironments(205);
    const pages: string[][] = [];
    let cursor: string | null = null;

    do {
      const body: ListBody = await page(
        "demo",
        cursor ? { limit: "100", cursor } : { limit: "100" }
      );
      pages.push(names(body));
      cursor = body.nextCursor;
    } while (cursor && pages.length < 5);

    expect(pages.map((environments) => environments.length)).toEqual([
      100, 100, 5,
    ]);
    expect(pages.flat()).toEqual(all);
  });

  it("sorts by the order as a number and then by name, not by the resource name", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      triggerTemplateObject({ name: "deploy" }),
      stageObject({ deployment: "demo", environment: "ten", order: 10 }),
      stageObject({ deployment: "demo", environment: "two", order: 2 }),
      stageObject({
        deployment: "demo",
        environment: "beta",
        order: 2,
        resourceName: "demo-a",
      }),
      stageObject({ deployment: "demo", environment: "alpha", order: 2 })
    );

    const first = await page("demo", { limit: "2" });
    const second = await page("demo", {
      limit: "2",
      cursor: first.nextCursor!,
    });

    expect([...names(first), ...names(second)]).toEqual([
      "alpha",
      "beta",
      "two",
      "ten",
    ]);
  });

  it("gives two Stages with one order and one name on two pages, one time each", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      triggerTemplateObject({ name: "deploy" }),
      stageObject({
        deployment: "demo",
        environment: "qa",
        order: 1,
        resourceName: "demo-qa-2",
        targetNamespace: "qa-2",
      }),
      stageObject({
        deployment: "demo",
        environment: "qa",
        order: 1,
        resourceName: "demo-qa-1",
        targetNamespace: "qa-1",
      })
    );

    const first = await page("demo", { limit: "1" });
    const second = await page("demo", {
      limit: "1",
      cursor: first.nextCursor!,
    });

    expect(first.items.map((item) => item.namespace)).toEqual(["qa-1"]);
    expect(second.items.map((item) => item.namespace)).toEqual(["qa-2"]);
    expect(second.nextCursor).toBeNull();
  });

  it("continues after the cursor place when the cluster changes between two pages", async () => {
    addEnvironments(4);
    const first = await page("demo", { limit: "2" });

    cluster.remove("Stage", "demo-env-002");
    cluster.add(
      stageObject({ deployment: "demo", environment: "early", order: -1 }),
      stageObject({ deployment: "demo", environment: "env-000", order: 1 }),
      stageObject({ deployment: "demo", environment: "env-002-b", order: 1 })
    );
    const second = await page("demo", {
      limit: "5",
      cursor: first.nextCursor!,
    });

    expect(names(second)).toEqual(["env-002-b", "env-003", "env-004"]);
  });

  it.each([
    ["0", "`limit` must be 1 or more."],
    ["101", "`limit` must be 100 or less."],
    ["-1", "`limit` must be 1 or more."],
    ["1.5", "`limit` must be an integer."],
    ["ten", "`limit` must be a number."],
  ])("refuses limit %s with invalid_input", async (limit, rule) => {
    addEnvironments(2);

    expectInvalidInput(
      await list("demo", { limit }),
      `The input is not valid. ${rule}`
    );
  });

  it("takes the cursor of a list with no namespace in a call that gives the default namespace", async () => {
    addEnvironments(3);
    const first = await page("demo", { limit: "2" });

    const second = await page("demo", {
      limit: "2",
      namespace: "edp",
      cursor: first.nextCursor!,
    });

    expect(names(second)).toEqual(["env-003"]);
  });

  it("refuses a cursor that is not the nextCursor of this list, with invalid_input", async () => {
    addEnvironments(3);
    cluster.add(
      cdPipelineObject({ name: "demo-2" }),
      cdPipelineObject({ name: "demo", namespace: "team-b" }),
      stageObject({ deployment: "demo-2", environment: "dev", order: 0 }),
      stageObject({ deployment: "demo-2", environment: "qa", order: 1 }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        namespace: "team-b",
      })
    );
    const { nextCursor } = await page("demo", { limit: "1" });
    const otherDeployment = (await page("demo-2", { limit: "1" })).nextCursor;
    const deploymentsResponse = await app.inject({
      method: "GET",
      url: "/rest/v1/deployments",
      query: { limit: "1" },
    });
    const deploymentsCursor = (deploymentsResponse.json() as ListBody)
      .nextCursor;
    expect(otherDeployment).toEqual(expect.any(String));
    expect(deploymentsCursor).toEqual(expect.any(String));

    for (const query of [
      ...forgedCursors(nextCursor!, [
        ["env-001"],
        [0],
        ["0", "env-001"],
        [0, 1],
        [0, "env-001", "x"],
      ]).map((cursor) => ({ cursor })),
      { cursor: otherDeployment! },
      { cursor: deploymentsCursor! },
      { cursor: nextCursor!, namespace: "team-b" },
    ] as Record<string, string>[]) {
      expectInvalidInput(
        await list("demo", query),
        "The input is not valid. `cursor` is not the nextCursor of a list with the same filters."
      );
    }
  });

  it("refuses a cursor that is not valid before the read of the cluster, also below a Deployment that does not exist", async () => {
    cluster.callerHasRbac = false;

    for (const deployment of ["demo", "ghost"]) {
      expectInvalidInput(
        await list(deployment, { cursor: "not-a-cursor" }),
        "The input is not valid. `cursor` is not the nextCursor of a list with the same filters."
      );
    }
    expect(k8s.getResource).not.toHaveBeenCalled();
    expect(k8s.listResource).not.toHaveBeenCalled();
  });

  it("refuses a cursor of 8193 characters, with invalid_input", async () => {
    expectInvalidInput(
      await list("demo", { cursor: "a".repeat(8193) }),
      "The input is not valid. `cursor` must have 8192 or fewer characters."
    );
  });
});

describe("GET /rest/v1/deployments/:deployment/environments: errors", () => {
  it("gives 404 deployment_not_found with the Deployment and the namespace, also when a Stage names the Deployment", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo", namespace: "team-b" }),
      stageObject({ deployment: "demo", environment: "dev", order: 0 })
    );

    const response = await list("demo");

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "NOT_FOUND",
      reason: "deployment_not_found",
      message: "The namespace edp has no Deployment demo.",
    });
    expectNoInternalText(response.body);
    expect(
      logLineOf(logLines, response, "cdpipeline 'demo' not found")
    ).toBeDefined();
  });

  it("gives 403 permission_denied with the verb get for Deployments, also for a Deployment that does not exist", async () => {
    addDemo();
    cluster.callerHasRbac = false;

    for (const deployment of ["demo", "ghost"]) {
      const response = await list(deployment);

      expect(response.statusCode).toBe(403);
      expect((response.json() as RestErrorBody).error).toEqual({
        code: "FORBIDDEN",
        reason: "permission_denied",
        message: `The Caller has no permission to get Deployments in the namespace edp. ${PERMISSION_ADVICE}`,
      });
      expectNoInternalText(response.body);
      expect(
        logLineOf(logLines, response, "cannot get resource")
      ).toBeDefined();
    }
  });

  it("gives 403 permission_denied for Environments to a Caller who can read the Deployment and not its Stages", async () => {
    addDemo();
    cluster.forbiddenKinds.add("Stage");

    const response = await list("demo", { namespace: "edp" });

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "FORBIDDEN",
      reason: "permission_denied",
      message: `The Caller has no permission to list Environments in the namespace edp. ${PERMISSION_ADVICE}`,
    });
    expectNoInternalText(response.body);
    expect(logLineOf(logLines, response, "cannot list resource")).toContain(
      "stages"
    );
  });

  it("gives 404 deployment_not_found, not permission_denied, for a Deployment that does not exist to a Caller who cannot list the Stages", async () => {
    cluster.forbiddenKinds.add("Stage");

    const response = await list("ghost");

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error.reason).toBe(
      "deployment_not_found"
    );
  });

  it("gives 403 permission_denied for TriggerTemplates to a Caller who can read the Deployment and its Stages and not the TriggerTemplates", async () => {
    addDemo();
    cluster.forbiddenKinds.add("TriggerTemplate");

    const response = await list("demo");

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "FORBIDDEN",
      reason: "permission_denied",
      message: `The Caller has no permission to get TriggerTemplates in the namespace edp. ${PERMISSION_ADVICE}`,
    });
    expectNoInternalText(response.body);
    expect(logLineOf(logLines, response, "cannot get resource")).toContain(
      "triggertemplates"
    );
  });

  it("gives 403 permission_denied for Environments, not for TriggerTemplates, to a Caller who can read neither", async () => {
    addDemo();
    cluster.forbiddenKinds.add("Stage");
    cluster.forbiddenKinds.add("TriggerTemplate");

    const response = await list("demo");

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error.message).toBe(
      `The Caller has no permission to list Environments in the namespace edp. ${PERMISSION_ADVICE}`
    );
  });

  it("gives 401 unauthenticated when Kubernetes refuses the token", async () => {
    cluster.faultStatus = 401;

    const response = await list("demo");

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
    });
    expectNoInternalText(response.body);
  });

  it("gives 500 with the status phrase, and the Kubernetes error in the log, for a fault of the cluster", async () => {
    cluster.faultStatus = 500;

    const response = await list("demo");

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal Server Error",
      },
    });
    expect(
      logLineOf(logLines, response, "fault of the apiserver")
    ).toBeDefined();
  });

  it("gives 500 list_truncated, and no part of the list, for a Stage list with a continue token", async () => {
    addDemo();
    cluster.truncatedKinds.add("Stage");

    const response = await list("demo");

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        reason: "list_truncated",
        message:
          "The Kubernetes API returned a part of the Stage list in the namespace edp. Call again.",
      },
    });
    expect(
      logLineOf(
        logLines,
        response,
        "Stage list in namespace 'edp' was truncated"
      )
    ).toBeDefined();
  });

  it("refuses a list with no namespace when the Portal has no default namespace", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "");

    expectInvalidInput(
      await list("demo"),
      "The input is not valid. `namespace` is required: the Portal has no default namespace."
    );
  });

  it.each([
    [
      "demo",
      { namespace: "Team_B" },
      "`namespace` has a format that is not valid.",
    ],
    ["demo", { search: "dev" }, "`search` is not a known field."],
    ["demo", { type: "deploy" }, "`type` is not a known field."],
    ["demo", { environment: "dev" }, "`environment` is not a known field."],
    ["Demo_App", {}, "`deployment` has a format that is not valid."],
    ["a".repeat(254), {}, "`deployment` must have 253 or fewer characters."],
  ] as [string, Record<string, string>, string][])(
    "refuses the Deployment %s with %o, with invalid_input",
    async (deployment, query, rule) => {
      expectInvalidInput(
        await list(deployment, query),
        `The input is not valid. ${rule}`
      );
    }
  );

  it("gives 401 unauthenticated to a request with no session and no token", async () => {
    await app.close();
    ({ app, logLines } = await createRestTestApp("warn", null));

    const response = await list("demo");

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
    });
  });
});

describe("GET /rest/v1/deployments/:deployment/environments/:environment", () => {
  it("gives the object that the list gives for the Environment", async () => {
    addDemo();
    cluster.add(
      cdPipelineObject({ name: "demo", namespace: "team-b" }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 5,
        namespace: "team-b",
      })
    );

    const response = await read("demo", "dev");
    const listed = await page("demo");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(DEV);
    expect(listed.items[0]).toEqual(response.json());
  });

  it("finds the Environment by its name in the Deployment, not by the resource name", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      triggerTemplateObject({ name: "deploy" }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        resourceName: "demo-dev-manifest",
      })
    );

    const found = await read("demo", "dev");
    const byResourceName = await read("demo", "demo-dev-manifest");

    expect(found.statusCode).toBe(200);
    expect(found.json()).toMatchObject({ name: "dev", deployment: "demo" });
    expect(byResourceName.statusCode).toBe(404);
    expect((byResourceName.json() as RestErrorBody).error.reason).toBe(
      "environment_not_found"
    );
  });

  it("gives the Environment of the Deployment in the path when a different Deployment has an Environment with the same name", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      cdPipelineObject({ name: "billing" }),
      triggerTemplateObject({ name: "deploy" }),
      stageObject({
        deployment: "billing",
        environment: "dev",
        order: 0,
        cluster: "billing-cluster",
      }),
      stageObject({ deployment: "demo", environment: "dev", order: 0 })
    );

    const response = await read("demo", "dev");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(DEV);
  });

  it("gives 404 environment_not_found when only a different Deployment has the Environment, also when the resource names are the same", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      cdPipelineObject({ name: "a" }),
      cdPipelineObject({ name: "a-b" }),
      triggerTemplateObject({ name: "deploy" }),
      stageObject({ deployment: "billing", environment: "uat", order: 0 }),
      stageObject({ deployment: "a", environment: "b-c", order: 0 })
    );

    for (const [deployment, environment] of [
      ["demo", "uat"],
      ["a-b", "c"],
    ]) {
      const response = await read(deployment, environment);

      expect(response.statusCode).toBe(404);
      expect((response.json() as RestErrorBody).error).toEqual({
        code: "NOT_FOUND",
        reason: "environment_not_found",
        message: `The Deployment ${deployment} has no Environment ${environment}.`,
      });
    }
  });

  it("gives the Stage with the resource name `<deployment>-<name>` of two Stages with one name, also when the other comes first in the list", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      triggerTemplateObject({ name: "deploy" }),
      stageObject({
        deployment: "demo",
        environment: "qa",
        order: 1,
        resourceName: "demo-qa-manifest",
        targetNamespace: "qa-manifest",
      }),
      stageObject({
        deployment: "demo",
        environment: "qa",
        order: 2,
        targetNamespace: "qa-portal",
      })
    );

    const response = await read("demo", "qa");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      order: 2,
      namespace: "qa-portal",
      portalUrl: "http://localhost:8000/c/main/cdpipelines/edp/demo/stages/qa",
    });
  });

  it("gives the first in the list order of two Stages with one name when neither has the resource name `<deployment>-<name>`", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      triggerTemplateObject({ name: "deploy" }),
      stageObject({
        deployment: "demo",
        environment: "qa",
        order: 2,
        resourceName: "demo-qa-a",
        targetNamespace: "qa-a",
      }),
      stageObject({
        deployment: "demo",
        environment: "qa",
        order: 1,
        resourceName: "demo-qa-b",
        targetNamespace: "qa-b",
      })
    );

    const response = await read("demo", "qa");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ order: 1, namespace: "qa-b" });
  });

  it("gives 404 environment_not_found with the Deployment and the Environment", async () => {
    addDemo();

    const response = await read("demo", "uat");

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "NOT_FOUND",
      reason: "environment_not_found",
      message: "The Deployment demo has no Environment uat.",
    });
    expectNoInternalText(response.body);
    expect(
      logLineOf(
        logLines,
        response,
        "stage 'uat' of cdpipeline 'demo' not found"
      )
    ).toBeDefined();
  });

  it("keeps the tag and sends the status phrase for an Environment name that is not a public name", async () => {
    addDemo();

    const response = await read("demo", "o'brien%7Bx%7D");

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "NOT_FOUND",
      reason: "environment_not_found",
      message: "Not Found",
    });
  });

  it("reads an Environment whose name is not a DNS label", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      triggerTemplateObject({ name: "deploy" }),
      stageObject({
        deployment: "demo",
        environment: "QA_Europe",
        order: 0,
        resourceName: "demo-qa-europe",
      })
    );

    const response = await read("demo", "QA_Europe");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ name: "QA_Europe" });
  });

  it("gives 404 deployment_not_found, not environment_not_found, below a Deployment that does not exist", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo", namespace: "team-b" }),
      stageObject({ deployment: "demo", environment: "dev", order: 0 })
    );

    const response = await read("demo", "dev");

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "NOT_FOUND",
      reason: "deployment_not_found",
      message: "The namespace edp has no Deployment demo.",
    });
  });

  it("gives 403 permission_denied with the verb get for Deployments, also for an Environment that does not exist", async () => {
    addDemo();
    cluster.callerHasRbac = false;

    for (const environment of ["dev", "ghost"]) {
      const response = await read("demo", environment);

      expect(response.statusCode).toBe(403);
      expect((response.json() as RestErrorBody).error.message).toBe(
        `The Caller has no permission to get Deployments in the namespace edp. ${PERMISSION_ADVICE}`
      );
    }
  });

  it("gives 403 permission_denied for Environments to a Caller who can read the Deployment, also for an Environment that does not exist", async () => {
    addDemo();
    cluster.forbiddenKinds.add("Stage");

    for (const environment of ["dev", "ghost"]) {
      const response = await read("demo", environment);

      expect(response.statusCode).toBe(403);
      expect((response.json() as RestErrorBody).error).toEqual({
        code: "FORBIDDEN",
        reason: "permission_denied",
        message: `The Caller has no permission to list Environments in the namespace edp. ${PERMISSION_ADVICE}`,
      });
      expectNoInternalText(response.body);
    }
  });

  it("gives 403 permission_denied for TriggerTemplates for an Environment that exists, and 404 environment_not_found for one that does not", async () => {
    addDemo();
    cluster.forbiddenKinds.add("TriggerTemplate");

    const found = await read("demo", "dev");
    const missing = await read("demo", "uat");

    expect(found.statusCode).toBe(403);
    expect((found.json() as RestErrorBody).error.message).toBe(
      `The Caller has no permission to get TriggerTemplates in the namespace edp. ${PERMISSION_ADVICE}`
    );
    expect(missing.statusCode).toBe(404);
    expect((missing.json() as RestErrorBody).error.reason).toBe(
      "environment_not_found"
    );
  });

  it("reads the CDPipeline, the Stages of the namespace with no label selector, and the TriggerTemplates of the Environment one time each", async () => {
    addDemo();
    cluster.add(
      stageObject({
        deployment: "demo",
        environment: "uat",
        order: 3,
        cleanTemplate: "clean",
      })
    );

    await read("demo", "uat");

    expect(
      k8s.getResource.mock.calls
        .map(
          ([config, name, namespace]) => `${config.kind} ${name} ${namespace}`
        )
        .sort()
    ).toEqual([
      "CDPipeline demo edp",
      "TriggerTemplate clean edp",
      "TriggerTemplate deploy edp",
    ]);
    expect(
      k8s.listResource.mock.calls.map(([config, namespace, selector]) => [
        config.kind,
        namespace,
        selector ?? "",
      ])
    ).toEqual([["Stage", "edp", ""]]);
  });

  it.each([
    ["Demo_App", "dev", {}, "`deployment` has a format that is not valid."],
    [
      "demo",
      "a".repeat(254),
      {},
      "`environment` must have 253 or fewer characters.",
    ],
    ["demo", "dev", { limit: "5" }, "`limit` is not a known field."],
    ["demo", "dev", { cursor: "abc" }, "`cursor` is not a known field."],
    [
      "demo",
      "dev",
      { namespace: "Team_B" },
      "`namespace` has a format that is not valid.",
    ],
  ] as [string, string, Record<string, string>, string][])(
    "refuses the Deployment %s and the Environment %s with %o, with invalid_input",
    async (deployment, environment, query, rule) => {
      expectInvalidInput(
        await read(deployment, environment, query),
        `The input is not valid. ${rule}`
      );
    }
  );

  it("takes an Environment name of 253 characters", async () => {
    addDemo();

    const response = await read("demo", "a".repeat(253));

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error.reason).toBe(
      "environment_not_found"
    );
  });

  it("refuses a read with no namespace when the Portal has no default namespace", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "");

    expectInvalidInput(
      await read("demo", "dev"),
      "The input is not valid. `namespace` is required: the Portal has no default namespace."
    );
  });

  it("gives 401 unauthenticated when Kubernetes refuses the token", async () => {
    cluster.faultStatus = 401;

    const response = await read("demo", "dev");

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
    });
    expectNoInternalText(response.body);
  });

  it("gives 500 with the status phrase for a fault of the cluster", async () => {
    cluster.faultStatus = 503;

    const response = await read("demo", "dev");

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal Server Error",
      },
    });
    expect(
      logLineOf(logLines, response, "fault of the apiserver")
    ).toBeDefined();
  });

  it("gives 500 list_truncated for a Stage list with a continue token", async () => {
    addDemo();
    cluster.truncatedKinds.add("Stage");

    const response = await read("demo", "dev");

    expect(response.statusCode).toBe(500);
    expect((response.json() as RestErrorBody).error.reason).toBe(
      "list_truncated"
    );
  });
});
