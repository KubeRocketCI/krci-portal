import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { codebaseObject, FakeResources } from "./__fixtures__/k8sResources.js";
import { INTERNAL_TEXTS } from "./__fixtures__/pipelineRunStores.js";
import {
  createRestTestApp,
  expectInvalidInput,
  logLineOf,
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
  return app.inject({ method: "GET", url: "/rest/v1/projects", query });
}

interface ListBody {
  items: { name: string }[];
  nextCursor: string | null;
}

async function names(query: Record<string, string> = {}): Promise<string[]> {
  const response = await list(query);
  expect(response.statusCode, response.body).toBe(200);
  return (response.json() as ListBody).items.map((item) => item.name);
}

const GO_APP = {
  name: "go-app",
  namespace: "edp",
  type: "application",
  language: "go",
  buildTool: "go",
  framework: "gin",
  gitServer: "gitlab",
  gitUrl: "https://git.example.com/team/go-app",
  defaultBranch: "main",
  ciTool: "tekton",
  versioningType: "default",
  status: "created",
  message: null,
  available: true,
  portalUrl: "http://localhost:8000/c/main/projects/edp/go-app",
};

describe("GET /rest/v1/projects", () => {
  it("gives the Projects of the default namespace, sorted by name, with no total count", async () => {
    cluster.add(
      codebaseObject({ name: "java-lib", type: "library", lang: "java" }),
      codebaseObject({ name: "go-app" }),
      codebaseObject({ name: "other-app", namespace: "team-b" })
    );

    const response = await list();

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(Object.keys(body).sort()).toEqual(["items", "nextCursor"]);
    expect(body.nextCursor).toBeNull();
    expect(body.items.map((item: { name: string }) => item.name)).toEqual([
      "go-app",
      "java-lib",
    ]);
    expect(body.items[0]).toEqual(GO_APP);
  });

  it("gives a Project just after create, with no status, as not available", async () => {
    cluster.add(codebaseObject({ name: "go-app", status: null }));

    const response = await list();

    expect(response.statusCode).toBe(200);
    expect(response.json().items).toEqual([
      { ...GO_APP, gitUrl: null, status: null, available: false },
    ]);
  });

  it("gives the detailed message of a failed Project", async () => {
    cluster.add(
      codebaseObject({
        name: "go-app",
        status: {
          action: "git_server_provisioning",
          available: false,
          detailedMessage: "failed to clone the repository",
          failureCount: 3,
          git: "",
          lastTimeUpdated: "2026-12-10T09:18:11Z",
          result: "error",
          status: "failed",
          username: "system",
          value: "failed",
        },
      })
    );

    const response = await list();

    expect(response.json().items).toEqual([
      {
        ...GO_APP,
        gitUrl: null,
        status: "failed",
        message: "failed to clone the repository",
        available: false,
      },
    ]);
  });

  it("gives 200 with an empty list for a namespace with no Project", async () => {
    cluster.add(codebaseObject({ name: "go-app" }));

    const response = await list({ namespace: "team-b" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [], nextCursor: null });
  });

  it("gives null for a field that the Codebase holds as an empty text, and for a Git address that is not a web address", async () => {
    cluster.add(
      codebaseObject({
        name: "go-app",
        framework: "",
        status: {
          action: "setup_deployment_templates",
          available: true,
          detailedMessage: "",
          failureCount: 0,
          git: "pushed",
          gitWebUrl: "javascript:alert(1)",
          lastTimeUpdated: "2026-12-10T09:18:11Z",
          result: "success",
          status: "created",
          username: "system",
          value: "active",
        },
      })
    );

    const response = await list();

    expect(response.json().items).toEqual([
      { ...GO_APP, framework: null, gitUrl: null },
    ]);
  });

  it("gives a null portalUrl when the Portal has no cluster name", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAME", "");
    cluster.add(codebaseObject({ name: "go-app" }));

    const response = await list();

    expect(response.json().items).toEqual([{ ...GO_APP, portalUrl: null }]);
  });
});

describe("GET /rest/v1/projects: filters", () => {
  beforeEach(() => {
    cluster.add(
      codebaseObject({ name: "billing-api" }),
      codebaseObject({ name: "billing-lib", type: "library" }),
      codebaseObject({ name: "common-lib", type: "library" }),
      codebaseObject({ name: "e2e", type: "autotest" })
    );
  });

  it("gives only the Projects whose type is equal to `type`", async () => {
    expect(await names({ type: "library" })).toEqual([
      "billing-lib",
      "common-lib",
    ]);
  });

  it.each(["lib", "Library"])(
    "refuses the type %s with the list of the types",
    async (type) => {
      expectInvalidInput(
        await list({ type }),
        "The input is not valid. `type` must be one of: application, autotest, library, infrastructure, system."
      );
    }
  );

  it("gives the Projects whose name holds `search`, in each letter case", async () => {
    expect(await names({ search: "LIB" })).toEqual([
      "billing-lib",
      "common-lib",
    ]);
    expect(await names({ search: "illing-" })).toEqual([
      "billing-api",
      "billing-lib",
    ]);
    expect(await names({ search: "payments" })).toEqual([]);
  });

  it("applies `type` and `search` together", async () => {
    expect(await names({ type: "library", search: "Billing" })).toEqual([
      "billing-lib",
    ]);
  });
});

function addProjects(count: number): string[] {
  const projectNames = Array.from(
    { length: count },
    (_, i) => `app-${String(i + 1).padStart(3, "0")}`
  );
  cluster.add(...projectNames.map((name) => codebaseObject({ name })));
  return projectNames;
}

async function page(query: Record<string, string>): Promise<ListBody> {
  const response = await list(query);
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as ListBody;
}

describe("GET /rest/v1/projects: pages", () => {
  it("gives 50 Projects and a cursor with no limit", async () => {
    const all = addProjects(51);

    const body = await page({});

    expect(body.items.map((item) => item.name)).toEqual(all.slice(0, 50));
    expect(body.nextCursor).toEqual(expect.any(String));
  });

  it("gives 100 Projects with the largest limit", async () => {
    const all = addProjects(101);

    const body = await page({ limit: "100" });

    expect(body.items.map((item) => item.name)).toEqual(all.slice(0, 100));
    expect(body.nextCursor).toEqual(expect.any(String));
  });

  it("gives no cursor when the last Project is the last item of the page", async () => {
    addProjects(4);

    const first = await page({ limit: "2" });
    const second = await page({ limit: "2", cursor: first.nextCursor! });

    expect(first.items.map((item) => item.name)).toEqual([
      "app-001",
      "app-002",
    ]);
    expect(second.items.map((item) => item.name)).toEqual([
      "app-003",
      "app-004",
    ]);
    expect(second.nextCursor).toBeNull();
  });

  it("gives each of 205 Projects one time, in name order, on three pages", async () => {
    const all = addProjects(205);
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

  it("gives the names with a hyphen, a dot and a digit in the order of their code units, across pages", async () => {
    cluster.add(
      ...["app1", "app.1", "app", "app-1"].map((name) =>
        codebaseObject({ name })
      )
    );

    const first = await page({ limit: "3" });
    const second = await page({ limit: "3", cursor: first.nextCursor! });

    expect(first.items.map((item) => item.name)).toEqual([
      "app",
      "app-1",
      "app.1",
    ]);
    expect(second.items.map((item) => item.name)).toEqual(["app1"]);
  });

  it("gives the pages of a filtered list", async () => {
    addProjects(3);
    cluster.add(
      codebaseObject({ name: "lib-a", type: "library" }),
      codebaseObject({ name: "lib-b", type: "library" }),
      codebaseObject({ name: "lib-c", type: "library" })
    );
    const query = { type: "library", search: "LIB", limit: "2" };

    const first = await page(query);
    const second = await page({ ...query, cursor: first.nextCursor! });

    expect(first.items.map((item) => item.name)).toEqual(["lib-a", "lib-b"]);
    expect(second.items.map((item) => item.name)).toEqual(["lib-c"]);
    expect(second.nextCursor).toBeNull();
  });

  it("continues after the cursor name when the cluster changes between two pages", async () => {
    addProjects(4);
    const first = await page({ limit: "2" });

    cluster.remove("Codebase", "app-002");
    cluster.add(
      codebaseObject({ name: "app-000" }),
      codebaseObject({ name: "app-002-b" })
    );
    const second = await page({ limit: "5", cursor: first.nextCursor! });

    expect(second.items.map((item) => item.name)).toEqual([
      "app-002-b",
      "app-003",
      "app-004",
    ]);
  });

  it.each([
    ["0", "`limit` must be 1 or more."],
    ["101", "`limit` must be 100 or less."],
    ["-1", "`limit` must be 1 or more."],
    ["1.5", "`limit` must be an integer."],
    ["ten", "`limit` must be a number."],
  ])("refuses limit %s with invalid_input", async (limit, rule) => {
    addProjects(2);

    expectInvalidInput(
      await list({ limit }),
      `The input is not valid. ${rule}`
    );
  });

  it("takes the cursor of a list with no namespace in a call that gives the default namespace", async () => {
    addProjects(3);
    const first = await page({ limit: "2" });

    const second = await page({
      limit: "2",
      namespace: "edp",
      cursor: first.nextCursor!,
    });

    expect(second.items.map((item) => item.name)).toEqual(["app-003"]);
  });

  it("refuses a cursor that is not the nextCursor of this list, with invalid_input", async () => {
    addProjects(3);
    cluster.add(codebaseObject({ name: "app-001", namespace: "team-b" }));
    const { nextCursor } = await page({ limit: "1" });
    const forged = (cursor: unknown) =>
      Buffer.from(JSON.stringify(cursor)).toString("base64url");
    const decoded = JSON.parse(
      Buffer.from(nextCursor!, "base64url").toString()
    ) as Record<string, unknown>;

    for (const query of [
      { cursor: "not-a-cursor" },
      { cursor: nextCursor!.slice(0, -4) },
      { cursor: forged("app-001") },
      { cursor: forged({ ...decoded, q: "AAAAAAAAAAAAAAAAAAAAAA" }) },
      { cursor: forged({ ...decoded, k: ["app-001"] }) },
      { cursor: forged({ ...decoded, n: 7 }) },
      { cursor: forged({ ...decoded, n: "a".repeat(254) }) },
      { cursor: forged({ ...decoded, admin: true }) },
      { cursor: forged({ v: 1, q: decoded.q, k: 1, l: null, h: null }) },
      { cursor: nextCursor!, type: "application" },
      { cursor: nextCursor!, search: "app" },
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
  });

  it("refuses a cursor of 8193 characters, with invalid_input", async () => {
    expectInvalidInput(
      await list({ cursor: "a".repeat(8193) }),
      "The input is not valid. `cursor` must have 8192 or fewer characters."
    );
  });
});

function expectNoInternalText(text: string) {
  for (const internal of INTERNAL_TEXTS) expect(text).not.toContain(internal);
}

describe("GET /rest/v1/projects: errors", () => {
  it("gives 403 permission_denied with the namespace, the verb and the resource to a Caller with no list permission", async () => {
    cluster.add(codebaseObject({ name: "go-app", namespace: "team-b" }));
    cluster.callerHasRbac = false;

    const response = await list({ namespace: "team-b" });

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "FORBIDDEN",
      reason: "permission_denied",
      message:
        "The Caller has no permission to list Projects in the namespace team-b. " +
        "A platform administrator gives this permission. A call with the same token fails.",
    });
    expectNoInternalText(response.body);
    expect(logLineOf(logLines, response, "cannot list resource")).toBeDefined();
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

  it("refuses a list with no namespace when the Portal has no default namespace", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "");

    expectInvalidInput(
      await list(),
      "The input is not valid. `namespace` is required: the Portal has no default namespace."
    );
  });

  it.each([
    [{ namespace: "Team_B" }, "`namespace` has a format that is not valid."],
    [{ branch: "main" }, "`branch` is not a known field."],
    [{ search: " lib" }, "`search` has a format that is not valid."],
    [{ search: "billing_api" }, "`search` has a format that is not valid."],
    [
      { search: "a".repeat(254) },
      "`search` must have 253 or fewer characters.",
    ],
  ])("refuses %o with invalid_input", async (query, rule) => {
    expectInvalidInput(
      await list(query as Record<string, string>),
      `The input is not valid. ${rule}`
    );
  });

  it("takes a search of 253 characters", async () => {
    cluster.add(codebaseObject({ name: "go-app" }));

    expect(await names({ search: "a".repeat(253) })).toEqual([]);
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

function read(project: string, query: Record<string, string> = {}) {
  return app.inject({
    method: "GET",
    url: `/rest/v1/projects/${project}`,
    query,
  });
}

describe("GET /rest/v1/projects/:project", () => {
  it("gives the object that the list gives for the Project", async () => {
    cluster.add(
      codebaseObject({ name: "go-app" }),
      codebaseObject({ name: "go-app", namespace: "team-b", status: null })
    );

    const response = await read("go-app");
    const listed = (await list()).json() as ListBody;

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(GO_APP);
    expect(listed.items).toEqual([response.json()]);
  });

  it("reads the Project of the namespace in the query", async () => {
    cluster.add(
      codebaseObject({ name: "go-app" }),
      codebaseObject({ name: "go-app", namespace: "team-b", status: null })
    );

    const response = await read("go-app", { namespace: "team-b" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ...GO_APP,
      namespace: "team-b",
      gitUrl: null,
      status: null,
      available: false,
      portalUrl: "http://localhost:8000/c/main/projects/team-b/go-app",
    });
  });

  it("gives 404 project_not_found with the Project and the namespace", async () => {
    cluster.add(codebaseObject({ name: "go-app", namespace: "team-b" }));

    const response = await read("go-app");

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "NOT_FOUND",
      reason: "project_not_found",
      message: "The namespace edp has no Project go-app.",
    });
    expect(
      logLineOf(logLines, response, "codebase 'go-app' not found")
    ).toBeDefined();
  });

  it("gives 403 permission_denied with the verb get to a Caller with no get permission, also for a Project that does not exist", async () => {
    cluster.add(codebaseObject({ name: "go-app" }));
    cluster.callerHasRbac = false;

    for (const project of ["go-app", "ghost"]) {
      const response = await read(project);

      expect(response.statusCode).toBe(403);
      expect((response.json() as RestErrorBody).error).toEqual({
        code: "FORBIDDEN",
        reason: "permission_denied",
        message:
          "The Caller has no permission to get Projects in the namespace edp. " +
          "A platform administrator gives this permission. A call with the same token fails.",
      });
      expectNoInternalText(response.body);
      expect(
        logLineOf(logLines, response, "cannot get resource")
      ).toBeDefined();
    }
  });

  it.each([
    [
      "a name that is not a Kubernetes name",
      "Go_App",
      {},
      "`project` has a format that is not valid.",
    ],
    [
      "a name of 254 characters",
      "a".repeat(254),
      {},
      "`project` must have 253 or fewer characters.",
    ],
    ["a list field", "go-app", { limit: "5" }, "`limit` is not a known field."],
  ] as [string, string, Record<string, string>, string][])(
    "refuses %s with invalid_input",
    async (_, project, query, rule) => {
      expectInvalidInput(
        await read(project, query),
        `The input is not valid. ${rule}`
      );
    }
  );

  it("reads a Project whose name has a dot", async () => {
    cluster.add(codebaseObject({ name: "app.v2" }));

    const response = await read("app.v2");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ name: "app.v2" });
  });

  it("takes a name of 253 characters", async () => {
    const response = await read("a".repeat(253));

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error.reason).toBe(
      "project_not_found"
    );
  });

  it("gives 500 with the status phrase for a fault of the cluster", async () => {
    cluster.faultStatus = 503;

    const response = await read("go-app");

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
});
