import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import {
  cdPipelineObject,
  codebaseObject,
  FakeResources,
  stageObject,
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

function list(query: Record<string, string> = {}) {
  return app.inject({ method: "GET", url: "/rest/v1/deployments", query });
}

function read(deployment: string, query: Record<string, string> = {}) {
  return app.inject({
    method: "GET",
    url: `/rest/v1/deployments/${deployment}`,
    query,
  });
}

interface ListBody {
  items: { name: string; environments: string[] }[];
  nextCursor: string | null;
}

async function page(query: Record<string, string> = {}): Promise<ListBody> {
  const response = await list(query);
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as ListBody;
}

const DEMO = {
  name: "demo",
  namespace: "edp",
  description: null,
  projects: ["go-app"],
  environments: ["dev", "qa", "prod"],
  status: "created",
  message: null,
  available: true,
  portalUrl: "http://localhost:8000/c/main/cdpipelines/edp/demo",
};

function addDemo() {
  cluster.add(
    cdPipelineObject({ name: "demo" }),
    stageObject({ deployment: "demo", environment: "prod", order: 2 }),
    stageObject({ deployment: "demo", environment: "dev", order: 0 }),
    stageObject({ deployment: "demo", environment: "qa", order: 1 })
  );
}

const FAILED_STATUS = {
  action: "setup_initial_structure",
  available: false,
  detailed_message: "failed to create the Argo CD ApplicationSet",
  last_time_updated: "2026-12-11T09:30:42Z",
  result: "error",
  status: "failed",
  username: "system",
  value: "failed",
};

describe("GET /rest/v1/deployments", () => {
  it("gives the Deployments of the default namespace, sorted by name, with no total count", async () => {
    addDemo();
    cluster.add(
      cdPipelineObject({ name: "billing", applications: ["billing-api"] }),
      cdPipelineObject({ name: "other", namespace: "team-b" })
    );

    const response = await list();

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(Object.keys(body).sort()).toEqual(["items", "nextCursor"]);
    expect(body.nextCursor).toBeNull();
    expect(body.items.map((item: { name: string }) => item.name)).toEqual([
      "billing",
      "demo",
    ]);
    expect(body.items[1]).toEqual(DEMO);
  });

  it("gives the Environments in the order of the Environment, then by name, and only the Stages of each Deployment", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      cdPipelineObject({ name: "demo-qa" }),
      stageObject({ deployment: "demo", environment: "prod", order: 3 }),
      stageObject({ deployment: "demo", environment: "qa", order: 1 }),
      stageObject({ deployment: "demo", environment: "perf", order: 1 }),
      stageObject({ deployment: "demo", environment: "dev", order: 0 }),
      stageObject({ deployment: "demo-qa", environment: "smoke", order: 0 }),
      stageObject({
        deployment: "demo",
        environment: "other-ns",
        order: 0,
        namespace: "team-b",
      })
    );

    const body = await page();

    expect(
      body.items.map(({ name, environments }) => ({ name, environments }))
    ).toEqual([
      { name: "demo", environments: ["dev", "perf", "qa", "prod"] },
      { name: "demo-qa", environments: ["smoke"] },
    ]);
  });

  it("names each Environment by the Stage name in the Deployment, not by the resource name", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        resourceName: "demo-dev-manifest",
      })
    );

    expect((await page()).items[0].environments).toEqual(["dev"]);
  });

  it("gives a negative order first, and two Stages with one order and one name both, in the order of their resource names", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      stageObject({ deployment: "demo", environment: "dev", order: 0 }),
      stageObject({ deployment: "demo", environment: "sandbox", order: -1 }),
      stageObject({
        deployment: "demo",
        environment: "qa",
        order: 1,
        resourceName: "demo-qa-2",
      }),
      stageObject({
        deployment: "demo",
        environment: "qa",
        order: 1,
        resourceName: "demo-qa-1",
      })
    );

    expect((await page()).items[0].environments).toEqual([
      "sandbox",
      "dev",
      "qa",
      "qa",
    ]);
  });

  it("takes a Stage into the Deployment that its spec names, whatever its label", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      cdPipelineObject({ name: "billing" }),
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
        environment: "uat",
        order: 0,
        labelDeployment: "demo",
      }),
      stageObject({ deployment: "ghost", environment: "dev", order: 0 })
    );

    const body = await page();

    expect(
      body.items.map(({ name, environments }) => ({ name, environments }))
    ).toEqual([
      { name: "billing", environments: ["uat"] },
      { name: "demo", environments: ["dev", "qa"] },
    ]);
  });

  it("leaves out of each Deployment a Stage with no spec, which the API server admits", async () => {
    addDemo();
    cluster.add({
      apiVersion: "v2.edp.epam.com/v1",
      kind: "Stage",
      metadata: { name: "demo-draft", namespace: "edp" },
    });

    const listed = await list();
    const response = await read("demo");

    expect(listed.statusCode).toBe(200);
    expect(listed.json().items).toEqual([DEMO]);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(DEMO);
  });

  it("gives a Deployment just after create, with no status and no Environment, as not available", async () => {
    cluster.add(cdPipelineObject({ name: "demo", status: null }));

    const response = await list();

    expect(response.statusCode).toBe(200);
    expect(response.json().items).toEqual([
      {
        ...DEMO,
        environments: [],
        status: null,
        available: false,
      },
    ]);
  });

  it("gives the Environment of a Stage just after create, with no status", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      stageObject({
        deployment: "demo",
        environment: "dev",
        order: 0,
        status: null,
      })
    );

    expect((await page()).items[0].environments).toEqual(["dev"]);
  });

  it("gives the detailed message of a failed Deployment", async () => {
    cluster.add(cdPipelineObject({ name: "demo", status: FAILED_STATUS }));

    const response = await list();

    expect(response.json().items).toEqual([
      {
        ...DEMO,
        environments: [],
        status: "failed",
        message: "failed to create the Argo CD ApplicationSet",
        available: false,
      },
    ]);
  });

  it("gives the description and each Project of the Deployment in the order of the Deployment", async () => {
    cluster.add(
      cdPipelineObject({
        name: "demo",
        description: "Demo of the web shop",
        applications: ["web", "api"],
      })
    );

    expect((await list()).json().items).toEqual([
      {
        ...DEMO,
        description: "Demo of the web shop",
        projects: ["web", "api"],
        environments: [],
      },
    ]);
  });

  it("gives null for a field that the CDPipeline holds as an empty text", async () => {
    cluster.add(
      cdPipelineObject({
        name: "demo",
        description: "",
        status: { ...FAILED_STATUS, detailed_message: "", status: "" },
      })
    );

    expect((await list()).json().items).toEqual([
      {
        ...DEMO,
        environments: [],
        status: null,
        available: false,
      },
    ]);
  });

  it("gives 200 with an empty list for a namespace with no Deployment", async () => {
    addDemo();

    const response = await list({ namespace: "team-b" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [], nextCursor: null });
  });

  it("gives a null portalUrl when the Portal has no cluster name", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAME", "");
    addDemo();

    expect((await list()).json().items).toEqual([{ ...DEMO, portalUrl: null }]);
  });

  it("reads the CDPipelines and the Stages of the namespace one time each for a page, with no label selector", async () => {
    addDemo();
    cluster.add(cdPipelineObject({ name: "billing" }));

    await page({ limit: "1" });

    expect(k8s.getResource).not.toHaveBeenCalled();
    expect(
      k8s.listResource.mock.calls.map(([config, namespace, selector]) => [
        config.kind,
        namespace,
        selector ?? "",
      ])
    ).toEqual(
      expect.arrayContaining([
        ["CDPipeline", "edp", ""],
        ["Stage", "edp", ""],
      ])
    );
    expect(k8s.listResource).toHaveBeenCalledTimes(2);
  });
});

function addDeployments(count: number): string[] {
  const deploymentNames = Array.from(
    { length: count },
    (_, i) => `deploy-${String(i + 1).padStart(3, "0")}`
  );
  cluster.add(...deploymentNames.map((name) => cdPipelineObject({ name })));
  return deploymentNames;
}

describe("GET /rest/v1/deployments: pages", () => {
  it("gives 50 Deployments and a cursor with no limit", async () => {
    const all = addDeployments(51);

    const body = await page();

    expect(body.items.map((item) => item.name)).toEqual(all.slice(0, 50));
    expect(body.nextCursor).toEqual(expect.any(String));
  });

  it("gives 100 Deployments with the largest limit", async () => {
    const all = addDeployments(101);

    const body = await page({ limit: "100" });

    expect(body.items.map((item) => item.name)).toEqual(all.slice(0, 100));
    expect(body.nextCursor).toEqual(expect.any(String));
  });

  it("gives no cursor when the last Deployment is the last item of the page", async () => {
    addDeployments(4);

    const first = await page({ limit: "2" });
    const second = await page({ limit: "2", cursor: first.nextCursor! });

    expect(first.items.map((item) => item.name)).toEqual([
      "deploy-001",
      "deploy-002",
    ]);
    expect(second.items.map((item) => item.name)).toEqual([
      "deploy-003",
      "deploy-004",
    ]);
    expect(second.nextCursor).toBeNull();
  });

  it("gives each of 205 Deployments one time, in name order, on three pages", async () => {
    const all = addDeployments(205);
    const pages: string[][] = [];
    let cursor: string | null = null;

    do {
      const body: ListBody = await page(
        cursor ? { limit: "100", cursor } : { limit: "100" }
      );
      pages.push(body.items.map((item) => item.name));
      cursor = body.nextCursor;
    } while (cursor && pages.length < 5);

    expect(pages.map((names) => names.length)).toEqual([100, 100, 5]);
    expect(pages.flat()).toEqual(all);
  });

  it("gives the Environments of each Deployment on the second page", async () => {
    addDemo();
    cluster.add(cdPipelineObject({ name: "billing" }));

    const first = await page({ limit: "1" });
    const second = await page({ limit: "1", cursor: first.nextCursor! });

    expect(first.items).toMatchObject([{ name: "billing", environments: [] }]);
    expect(second.items).toEqual([DEMO]);
    expect(second.nextCursor).toBeNull();
  });

  it("gives the names with a hyphen, a dot and a digit in the order of their code units, across pages", async () => {
    cluster.add(
      ...["demo1", "demo.1", "demo", "demo-1"].map((name) =>
        cdPipelineObject({ name })
      )
    );

    const first = await page({ limit: "3" });
    const second = await page({ limit: "3", cursor: first.nextCursor! });

    expect(first.items.map((item) => item.name)).toEqual([
      "demo",
      "demo-1",
      "demo.1",
    ]);
    expect(second.items.map((item) => item.name)).toEqual(["demo1"]);
  });

  it("continues after the cursor name when the cluster changes between two pages", async () => {
    addDeployments(4);
    const first = await page({ limit: "2" });

    cluster.remove("CDPipeline", "deploy-002");
    cluster.add(
      cdPipelineObject({ name: "deploy-000" }),
      cdPipelineObject({ name: "deploy-002-b" })
    );
    const second = await page({ limit: "5", cursor: first.nextCursor! });

    expect(second.items.map((item) => item.name)).toEqual([
      "deploy-002-b",
      "deploy-003",
      "deploy-004",
    ]);
  });

  it.each([
    ["0", "`limit` must be 1 or more."],
    ["101", "`limit` must be 100 or less."],
    ["-1", "`limit` must be 1 or more."],
    ["1.5", "`limit` must be an integer."],
    ["ten", "`limit` must be a number."],
  ])("refuses limit %s with invalid_input", async (limit, rule) => {
    addDeployments(2);

    expectInvalidInput(
      await list({ limit }),
      `The input is not valid. ${rule}`
    );
  });

  it("takes the cursor of a list with no namespace in a call that gives the default namespace", async () => {
    addDeployments(3);
    const first = await page({ limit: "2" });

    const second = await page({
      limit: "2",
      namespace: "edp",
      cursor: first.nextCursor!,
    });

    expect(second.items.map((item) => item.name)).toEqual(["deploy-003"]);
  });

  it("refuses a cursor that is not the nextCursor of this list, with invalid_input", async () => {
    addDeployments(3);
    cluster.add(
      cdPipelineObject({ name: "deploy-001", namespace: "team-b" }),
      codebaseObject({ name: "deploy-001" }),
      codebaseObject({ name: "deploy-002" })
    );
    const { nextCursor } = await page({ limit: "1" });
    const projectsResponse = await app.inject({
      method: "GET",
      url: "/rest/v1/projects",
      query: { limit: "1" },
    });
    const projectsCursor = (projectsResponse.json() as ListBody).nextCursor;
    expect(projectsCursor).toEqual(expect.any(String));

    for (const query of [
      ...forgedCursors(nextCursor!, [["deploy-001"]]).map((cursor) => ({
        cursor,
      })),
      { cursor: projectsCursor! },
      { cursor: nextCursor!, namespace: "team-b" },
    ] as Record<string, string>[]) {
      expectInvalidInput(
        await list(query),
        "The input is not valid. `cursor` is not the nextCursor of a list with the same filters."
      );
    }
  });

  it("refuses a cursor that is not valid before the read of the cluster", async () => {
    cluster.callerHasRbac = false;

    expectInvalidInput(
      await list({ cursor: "not-a-cursor" }),
      "The input is not valid. `cursor` is not the nextCursor of a list with the same filters."
    );
    expect(k8s.listResource).not.toHaveBeenCalled();
  });

  it("refuses a cursor of 8193 characters, with invalid_input", async () => {
    expectInvalidInput(
      await list({ cursor: "a".repeat(8193) }),
      "The input is not valid. `cursor` must have 8192 or fewer characters."
    );
  });
});

describe("GET /rest/v1/deployments: errors", () => {
  it("gives 403 permission_denied for Deployments with the namespace and the verb list to a Caller with no list permission", async () => {
    cluster.add(cdPipelineObject({ name: "demo", namespace: "team-b" }));
    cluster.callerHasRbac = false;

    const response = await list({ namespace: "team-b" });

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "FORBIDDEN",
      reason: "permission_denied",
      message: `The Caller has no permission to list Deployments in the namespace team-b. ${PERMISSION_ADVICE}`,
    });
    expectNoInternalText(response.body);
    expect(logLineOf(logLines, response, "cannot list resource")).toBeDefined();
  });

  it("gives 403 permission_denied for Environments to a Caller who can list the Deployments and not the Stages", async () => {
    addDemo();
    cluster.forbiddenKinds.add("Stage");

    const response = await list();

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

  it("gives 403 permission_denied for Environments also for a namespace with no Deployment", async () => {
    cluster.forbiddenKinds.add("Stage");

    const response = await list({ namespace: "team-b" });

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error.message).toBe(
      `The Caller has no permission to list Environments in the namespace team-b. ${PERMISSION_ADVICE}`
    );
  });

  it("gives 403 permission_denied for Deployments, not for Environments, to a Caller who can read neither", async () => {
    cluster.forbiddenKinds.add("CDPipeline");
    cluster.forbiddenKinds.add("Stage");

    const response = await list();

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error.message).toBe(
      `The Caller has no permission to list Deployments in the namespace edp. ${PERMISSION_ADVICE}`
    );
  });

  it("gives 401 unauthenticated when Kubernetes refuses the token", async () => {
    cluster.faultStatus = 401;

    const response = await list();

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
    });
    expectNoInternalText(response.body);
  });

  it("gives 500 with the status phrase, and the Kubernetes error in the log, for a fault of the cluster", async () => {
    cluster.faultStatus = 500;

    const response = await list();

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

  it.each(["CDPipeline", "Stage"])(
    "gives 500 list_truncated, and no part of the list, for a %s list with a continue token",
    async (kind) => {
      addDemo();
      cluster.add(cdPipelineObject({ name: "billing" }));
      cluster.truncatedKinds.add(kind);

      const response = await list();

      expect(response.statusCode).toBe(500);
      expect(response.json()).toEqual({
        error: {
          code: "INTERNAL_SERVER_ERROR",
          reason: "list_truncated",
          message: `The Kubernetes API returned a part of the ${kind} list in the namespace edp. Call again.`,
        },
      });
      expect(
        logLineOf(
          logLines,
          response,
          `${kind} list in namespace 'edp' was truncated`
        )
      ).toBeDefined();
    }
  );

  it("refuses a list with no namespace when the Portal has no default namespace", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "");

    expectInvalidInput(
      await list(),
      "The input is not valid. `namespace` is required: the Portal has no default namespace."
    );
  });

  it.each([
    [{ namespace: "Team_B" }, "`namespace` has a format that is not valid."],
    [{ search: "demo" }, "`search` is not a known field."],
    [{ project: "go-app" }, "`project` is not a known field."],
    [{ environment: "dev" }, "`environment` is not a known field."],
  ])("refuses %o with invalid_input", async (query, rule) => {
    expectInvalidInput(
      await list(query as Record<string, string>),
      `The input is not valid. ${rule}`
    );
  });

  it("gives 401 unauthenticated to a request with no session and no token", async () => {
    await app.close();
    ({ app, logLines } = await createRestTestApp("warn", null));

    const response = await list();

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
    });
  });
});

describe("GET /rest/v1/deployments/:deployment", () => {
  it("gives the object that the list gives for the Deployment", async () => {
    addDemo();
    cluster.add(
      cdPipelineObject({ name: "demo", namespace: "team-b", status: null }),
      cdPipelineObject({ name: "billing" })
    );

    const response = await read("demo");
    const listed = (await list()).json() as ListBody;

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(DEMO);
    expect(listed.items[1]).toEqual(response.json());
  });

  it("gives the Environments in the order of the Environment, then by name, and only the Stages whose spec names the Deployment", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo" }),
      stageObject({ deployment: "demo", environment: "prod", order: 3 }),
      stageObject({ deployment: "demo", environment: "qa", order: 1 }),
      stageObject({ deployment: "demo", environment: "perf", order: 1 }),
      stageObject({ deployment: "demo", environment: "dev", order: 0 }),
      stageObject({ deployment: "demo-qa", environment: "smoke", order: 0 }),
      stageObject({
        deployment: "billing",
        environment: "uat",
        order: 1,
        labelDeployment: "demo",
      }),
      stageObject({
        deployment: "demo",
        environment: "stage",
        order: 2,
        labelDeployment: null,
      }),
      stageObject({
        deployment: "demo",
        environment: "other-ns",
        order: 0,
        namespace: "team-b",
      })
    );

    const response = await read("demo");

    expect(response.statusCode).toBe(200);
    expect(response.json().environments).toEqual([
      "dev",
      "perf",
      "qa",
      "stage",
      "prod",
    ]);
  });

  it("reads the CDPipeline and the Stages of the namespace one time each, with no label selector", async () => {
    addDemo();

    await read("demo");

    expect(
      k8s.getResource.mock.calls.map(([config, name, namespace]) => [
        config.kind,
        name,
        namespace,
      ])
    ).toEqual([["CDPipeline", "demo", "edp"]]);
    expect(
      k8s.listResource.mock.calls.map(([config, namespace, selector]) => [
        config.kind,
        namespace,
        selector ?? "",
      ])
    ).toEqual([["Stage", "edp", ""]]);
  });

  it("gives an empty Environment list for a Deployment just after create, with no status", async () => {
    cluster.add(cdPipelineObject({ name: "demo", status: null }));

    const response = await read("demo");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ...DEMO,
      environments: [],
      status: null,
      available: false,
    });
  });

  it("reads the Deployment of the namespace in the query", async () => {
    addDemo();
    cluster.add(
      cdPipelineObject({ name: "demo", namespace: "team-b", status: null }),
      stageObject({
        deployment: "demo",
        environment: "uat",
        order: 0,
        namespace: "team-b",
      })
    );

    const response = await read("demo", { namespace: "team-b" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ...DEMO,
      namespace: "team-b",
      environments: ["uat"],
      status: null,
      available: false,
      portalUrl: "http://localhost:8000/c/main/cdpipelines/team-b/demo",
    });
  });

  it("gives 404 deployment_not_found with the Deployment and the namespace, also when a Stage names the Deployment", async () => {
    cluster.add(
      cdPipelineObject({ name: "demo", namespace: "team-b" }),
      stageObject({ deployment: "demo", environment: "dev", order: 0 })
    );

    const response = await read("demo");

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

  it("gives 404 deployment_not_found, not permission_denied, for a Deployment that does not exist to a Caller who cannot list the Stages", async () => {
    cluster.forbiddenKinds.add("Stage");

    const response = await read("ghost");

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error.reason).toBe(
      "deployment_not_found"
    );
  });

  it("gives 403 permission_denied with the verb get to a Caller with no get permission, also for a Deployment that does not exist", async () => {
    addDemo();
    cluster.callerHasRbac = false;

    for (const deployment of ["demo", "ghost"]) {
      const response = await read(deployment);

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

    const response = await read("demo");

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "FORBIDDEN",
      reason: "permission_denied",
      message: `The Caller has no permission to list Environments in the namespace edp. ${PERMISSION_ADVICE}`,
    });
    expectNoInternalText(response.body);
    expect(logLineOf(logLines, response, "cannot list resource")).toBeDefined();
  });

  it.each([
    [
      "a name that is not a Kubernetes name",
      "Demo_App",
      {},
      "`deployment` has a format that is not valid.",
    ],
    [
      "a name of 254 characters",
      "a".repeat(254),
      {},
      "`deployment` must have 253 or fewer characters.",
    ],
    ["a list field", "demo", { limit: "5" }, "`limit` is not a known field."],
    [
      "a namespace that is not a Kubernetes name",
      "demo",
      { namespace: "Team_B" },
      "`namespace` has a format that is not valid.",
    ],
  ] as [string, string, Record<string, string>, string][])(
    "refuses %s with invalid_input",
    async (_, deployment, query, rule) => {
      expectInvalidInput(
        await read(deployment, query),
        `The input is not valid. ${rule}`
      );
    }
  );

  it("reads a Deployment whose name has a dot", async () => {
    cluster.add(cdPipelineObject({ name: "demo.v2" }));

    const response = await read("demo.v2");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ name: "demo.v2" });
  });

  it("takes a name of 253 characters", async () => {
    const response = await read("a".repeat(253));

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error.reason).toBe(
      "deployment_not_found"
    );
  });

  it("refuses a read with no namespace when the Portal has no default namespace", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "");

    expectInvalidInput(
      await read("demo"),
      "The input is not valid. `namespace` is required: the Portal has no default namespace."
    );
  });

  it("gives 401 unauthenticated when Kubernetes refuses the token", async () => {
    cluster.faultStatus = 401;

    const response = await read("demo");

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
    });
    expectNoInternalText(response.body);
  });

  it("gives 500 with the status phrase for a fault of the cluster", async () => {
    cluster.faultStatus = 503;

    const response = await read("demo");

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

  it("gives 500 list_truncated, and no part of the Environments, for a Stage list with a continue token", async () => {
    addDemo();
    cluster.truncatedKinds.add("Stage");

    const response = await read("demo");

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
});
