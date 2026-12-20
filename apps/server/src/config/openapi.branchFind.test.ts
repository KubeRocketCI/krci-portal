import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import {
  LAST_BUILD_RUN_CONCURRENCY,
  LAST_BUILD_RUNS_HISTORY_BUDGET_MS,
} from "@my-project/trpc/facades/pipelineRun/lastBuildRuns.js";
import {
  BRANCH_FIND_DEFAULT_LIMIT,
  BRANCH_FIND_MAX_LIMIT,
} from "@my-project/trpc/schemas/branch.js";
import {
  codebaseBranchObject,
  codebaseObject,
  FakeResources,
  staleCondition,
  type CodebaseBranchFixture,
} from "./__fixtures__/k8sResources.js";
import {
  FakeRunHistory,
  pipelineRunObject,
  taskRunObject,
  type RunFixture,
} from "./__fixtures__/pipelineRunStores.js";
import {
  createRestTestApp,
  expectInvalidInput,
  expectNoInternalText,
  forgedCursors,
  logLineOf,
  logLinesOf,
  PERMISSION_ADVICE,
  type RestErrorBody,
} from "./__fixtures__/restTestApp.js";
import { FakeRunResults } from "./__fixtures__/runResults.js";

const k8s = vi.hoisted(() => ({
  KubeConfig: {},
  getResource: vi.fn(),
  listResource: vi.fn(),
  listAllResources: vi.fn(),
}));

vi.mock("@my-project/trpc/clients/k8s/index.js", () => ({
  K8sClient: Object.assign(
    vi.fn(function () {
      return k8s;
    }),
    { fromToken: vi.fn(() => k8s) }
  ),
}));

const runHistoryPort = vi.hoisted(() => ({
  clientOf: ((): unknown => {
    throw new Error("no run history in this test");
  }) as (namespace: string) => unknown,
}));

vi.mock(
  "@my-project/trpc/clients/tektonResults/index.js",
  async (importActual) => ({
    ...(await importActual<object>()),
    createTektonResultsClient: (namespace: string) =>
      runHistoryPort.clientOf(namespace),
  })
);

let app: FastifyInstance;
let logLines: string[];
let cluster: FakeResources;
let records: FakeRunHistory;
let results: FakeRunResults;

beforeEach(async () => {
  vi.clearAllMocks();
  for (const fake of Object.values(k8s)) {
    if (vi.isMockFunction(fake)) fake.mockReset();
  }
  vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "edp");
  vi.stubEnv("DEFAULT_CLUSTER_NAME", "main");
  cluster = new FakeResources();
  cluster.install(k8s);
  records = new FakeRunHistory();
  results = new FakeRunResults();
  runHistoryPort.clientOf = (namespace) => ({
    ...(records.client(namespace) as object),
    ...(results.client(namespace) as object),
  });
  ({ app, logLines } = await createRestTestApp("warn"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await app.close();
});

function find(query: Record<string, string> = { name: "main" }) {
  return app.inject({ method: "GET", url: "/rest/v1/branches", query });
}

interface Item {
  name: string;
  project: string;
  lastBuildRun: unknown;
}

interface FindBody {
  items: Item[];
  nextCursor: string | null;
  archive: string;
}

async function page(query: Record<string, string>): Promise<FindBody> {
  const response = await find(query);
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as FindBody;
}

function readBranch(project: string, branch: string, namespace = "edp") {
  return app.inject({
    method: "GET",
    url: `/rest/v1/projects/${project}/branches/${encodeURIComponent(branch)}`,
    query: { namespace },
  });
}

function addProjects(...projects: string[]): void {
  cluster.add(...projects.map((name) => codebaseObject({ name })));
}

function addBranch(
  project: string,
  branch: string,
  over: Partial<CodebaseBranchFixture> = {}
): void {
  cluster.add(
    codebaseBranchObject({
      name: `${project}-${branch.replaceAll("/", "-")}`,
      project,
      branch,
      ...over,
    })
  );
}

describe("GET /rest/v1/branches: rows", () => {
  it("gives the Branch of each Project that has it, sorted by Project name, and none for a Project that has not", async () => {
    addProjects("web-ui", "api-server", "docs");
    addBranch("web-ui", "main");
    addBranch("docs", "develop");
    addBranch("api-server", "main");

    const response = await find({ name: "main" });

    expect(response.statusCode).toBe(200);
    const body = response.json() as FindBody;
    expect(Object.keys(body).sort()).toEqual([
      "archive",
      "items",
      "nextCursor",
    ]);
    expect(body.nextCursor).toBeNull();
    expect(body.archive).toBe("ready");
    expect(body.items.map((item) => item.project)).toEqual([
      "api-server",
      "web-ui",
    ]);
  });

  it("gives each item as the Branch read gives it, with `lastBuildRun` added, also for a stale and a just created Branch", async () => {
    addProjects("api-server", "web-ui", "docs");
    addBranch("api-server", "feature/x", {
      release: true,
      version: "1.4.0-RC",
      pipelines: { build: "gitlab-go-gin-app-build-semver" },
    });
    addBranch("web-ui", "feature/x", {
      staleMark: { label: true, condition: staleCondition(true) },
    });
    addBranch("docs", "feature/x", { status: null });

    const body = await page({ name: "feature/x" });

    expect(body.items.map((item) => item.project)).toEqual([
      "api-server",
      "docs",
      "web-ui",
    ]);
    for (const item of body.items) {
      const read = await readBranch(item.project, "feature/x");
      expect(read.statusCode, read.body).toBe(200);
      expect(item).toEqual({ ...read.json(), lastBuildRun: null });
    }
    expect(body.items[1]).toMatchObject({ status: null, available: false });
    expect(body.items[2]).toMatchObject({ stale: true, available: false });
  });

  it("matches the Git branch name exactly: not another case, a prefix, a suffix, a path part, or a resource name", async () => {
    addProjects("api-server");
    addBranch("api-server", "Main");
    addBranch("api-server", "main-2");
    addBranch("api-server", "release/main");
    addBranch("api-server", "domain");
    cluster.add(
      codebaseBranchObject({
        name: "main",
        project: "api-server",
        branch: "develop",
      })
    );

    const body = await page({ name: "main" });

    expect(body.items).toEqual([]);
  });

  it("matches a Git branch name with slashes, as it is sent in the query", async () => {
    addProjects("api-server", "web-ui");
    addBranch("api-server", "release/2026/q4");
    addBranch("web-ui", "release/2026");

    const body = await page({ name: "release/2026/q4" });

    expect(body.items.map((item) => item.project)).toEqual(["api-server"]);
  });

  it("leaves out a Branch with no Project label, a label of another Project, and a Branch whose Project does not exist", async () => {
    addProjects("api-server", "web-ui", "docs");
    addBranch("api-server", "main");
    addBranch("web-ui", "main", { labelProject: null });
    addBranch("docs", "main", { labelProject: "api-server" });
    addBranch("ghost", "main");

    const body = await page({ name: "main" });

    expect(body.items.map((item) => item.project)).toEqual(["api-server"]);
  });

  it("reads the namespace of the query only", async () => {
    addProjects("api-server");
    addBranch("api-server", "main");
    cluster.add(
      codebaseObject({ name: "web-ui", namespace: "team-b" }),
      codebaseBranchObject({
        name: "web-ui-main",
        project: "web-ui",
        branch: "main",
        namespace: "team-b",
      })
    );

    const body = await page({ name: "main", namespace: "team-b" });

    expect(body.items).toEqual([
      expect.objectContaining({
        project: "web-ui",
        portalUrl:
          "http://localhost:8000/c/main/projects/team-b/web-ui?tab=branches",
      }),
    ]);
    expect((await page({ name: "main" })).items.map((i) => i.project)).toEqual([
      "api-server",
    ]);
  });

  it("gives 200 with an empty list when no Branch has the name, and for a namespace with no resources", async () => {
    addProjects("api-server");
    addBranch("api-server", "develop");

    for (const query of [
      { name: "main" },
      { name: "main", namespace: "empty-ns" },
    ] as Record<string, string>[]) {
      const response = await find(query);

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        items: [],
        nextCursor: null,
        archive: "ready",
      });
    }
  });
});

describe("GET /rest/v1/branches: pages", () => {
  function addFeature(count: number): string[] {
    const projects = Array.from(
      { length: count },
      (_, i) => `app-${String(i + 1).padStart(3, "0")}`
    );
    addProjects(...projects);
    // Resource names sort in the reverse order of the Project names.
    projects.forEach((project, i) =>
      cluster.add(
        codebaseBranchObject({
          name: `zz-${String(count - i).padStart(3, "0")}`,
          project,
          branch: "feature/login",
        })
      )
    );
    return projects;
  }

  it("gives the default number of items and a cursor with no limit", async () => {
    const all = addFeature(BRANCH_FIND_DEFAULT_LIMIT + 1);

    const body = await page({ name: "feature/login" });

    expect(body.items.map((item) => item.project)).toEqual(
      all.slice(0, BRANCH_FIND_DEFAULT_LIMIT)
    );
    expect(body.nextCursor).toEqual(expect.any(String));
  });

  it("gives the largest number of items with the largest limit", async () => {
    const all = addFeature(BRANCH_FIND_MAX_LIMIT + 1);

    const body = await page({
      name: "feature/login",
      limit: String(BRANCH_FIND_MAX_LIMIT),
    });

    expect(body.items.map((item) => item.project)).toEqual(
      all.slice(0, BRANCH_FIND_MAX_LIMIT)
    );
    expect(body.nextCursor).toEqual(expect.any(String));
  });

  it("gives no cursor when the last item is the last row", async () => {
    addFeature(4);

    const first = await page({ name: "feature/login", limit: "2" });
    const second = await page({
      name: "feature/login",
      limit: "2",
      cursor: first.nextCursor!,
    });

    expect(first.nextCursor).toEqual(expect.any(String));
    expect(second.items.map((item) => item.project)).toEqual([
      "app-003",
      "app-004",
    ]);
    expect(second.nextCursor).toBeNull();
  });

  it("gives each Branch one time, in the order of the Project names, on three pages", async () => {
    const size = BRANCH_FIND_DEFAULT_LIMIT;
    const all = addFeature(2 * size + 5);
    const seen: string[][] = [];
    let cursor: string | null = null;

    do {
      const body: FindBody = await page({
        name: "feature/login",
        limit: String(size),
        ...(cursor ? { cursor } : {}),
      });
      seen.push(body.items.map((item) => item.project));
      cursor = body.nextCursor;
    } while (cursor && seen.length < 5);

    expect(seen.map((projects) => projects.length)).toEqual([size, size, 5]);
    expect(seen.flat()).toEqual(all);
  });

  it("gives two Branch resources of one Project with one Git branch name on two pages, in the order of the resource names, one time each", async () => {
    addProjects("api-server", "web-ui");
    cluster.add(
      codebaseBranchObject({
        name: "api-server-main-b",
        project: "api-server",
        branch: "main",
        version: "b",
      }),
      codebaseBranchObject({
        name: "api-server-main-a",
        project: "api-server",
        branch: "main",
        version: "a",
      })
    );
    addBranch("web-ui", "main");
    const seen: string[] = [];
    let cursor: string | undefined;

    for (let call = 0; call < 3; call++) {
      const body = await page({
        name: "main",
        limit: "1",
        ...(cursor ? { cursor } : {}),
      });
      expect(body.items).toHaveLength(1);
      const item = body.items[0] as Item & { version: string | null };
      seen.push(`${item.project} ${item.version}`);
      cursor = body.nextCursor ?? undefined;
    }

    expect(seen).toEqual(["api-server a", "api-server b", "web-ui null"]);
    expect(cursor).toBeUndefined();
  });

  it("continues after the place of the cursor when the cluster changes between two pages", async () => {
    addFeature(4);
    const first = await page({ name: "feature/login", limit: "2" });

    addProjects("app-000", "app-002-b");
    addBranch("app-000", "feature/login");
    addBranch("app-002-b", "feature/login");
    cluster.remove("CodebaseBranch", "zz-002");
    const second = await page({
      name: "feature/login",
      limit: "5",
      cursor: first.nextCursor!,
    });

    expect(second.items.map((item) => item.project)).toEqual([
      "app-002-b",
      "app-004",
    ]);
  });

  it.each([
    ["0", "`limit` must be 1 or more."],
    [
      String(BRANCH_FIND_MAX_LIMIT + 1),
      `\`limit\` must be ${BRANCH_FIND_MAX_LIMIT} or less.`,
    ],
    ["-1", "`limit` must be 1 or more."],
    ["1.5", "`limit` must be an integer."],
    ["ten", "`limit` must be a number."],
  ])("refuses limit %s with invalid_input", async (limit, rule) => {
    addFeature(2);

    expectInvalidInput(
      await find({ name: "feature/login", limit }),
      `The input is not valid. ${rule}`
    );
  });

  it("takes the cursor of a call with no namespace in a call that gives the default namespace", async () => {
    addFeature(3);
    const first = await page({ name: "feature/login", limit: "2" });

    const second = await page({
      name: "feature/login",
      limit: "2",
      namespace: "edp",
      cursor: first.nextCursor!,
    });

    expect(second.items.map((item) => item.project)).toEqual(["app-003"]);
  });

  it("refuses a cursor that is not the nextCursor of this list, with invalid_input", async () => {
    addFeature(3);
    addProjects("other");
    addBranch("other", "main");
    addBranch("app-001", "extra");
    const { nextCursor } = await page({ name: "feature/login", limit: "1" });
    const branchList = await app.inject({
      method: "GET",
      url: "/rest/v1/projects/app-001/branches",
      query: { limit: "1" },
    });
    const branchListCursor = (branchList.json() as FindBody).nextCursor!;

    for (const query of [
      ...forgedCursors(nextCursor!, [[], [7], ["a", "b"]]).map((cursor) => ({
        name: "feature/login",
        cursor,
      })),
      { name: "feature/login", cursor: branchListCursor },
      { name: "main", cursor: nextCursor! },
      { name: "feature/login", cursor: nextCursor!, namespace: "team-b" },
    ]) {
      expectInvalidInput(
        await find(query),
        "The input is not valid. `cursor` is not the nextCursor of a list with the same filters."
      );
    }
  });

  it("refuses a cursor that is not valid before the read of the cluster", async () => {
    cluster.callerHasRbac = false;

    expectInvalidInput(
      await find({ name: "main", cursor: "not-a-cursor" }),
      "The input is not valid. `cursor` is not the nextCursor of a list with the same filters."
    );
  });
});

describe("GET /rest/v1/branches: errors", () => {
  it("gives 403 permission_denied for Projects to a Caller with no permission", async () => {
    addProjects("api-server");
    addBranch("api-server", "main");
    cluster.callerHasRbac = false;

    const response = await find();

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "FORBIDDEN",
      reason: "permission_denied",
      message: `The Caller has no permission to list Projects in the namespace edp. ${PERMISSION_ADVICE}`,
    });
    expectNoInternalText(response.body);
    expect(logLineOf(logLines, response, "cannot list resource")).toBeDefined();
  });

  it("gives 403 permission_denied for Branches to a Caller who can list the Projects and not the Branches", async () => {
    addProjects("api-server");
    addBranch("api-server", "main");
    cluster.forbiddenKinds.add("CodebaseBranch");

    const response = await find();

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "FORBIDDEN",
      reason: "permission_denied",
      message: `The Caller has no permission to list Branches in the namespace edp. ${PERMISSION_ADVICE}`,
    });
    expectNoInternalText(response.body);
    expect(logLineOf(logLines, response, "cannot list resource")).toBeDefined();
  });

  it("gives 401 unauthenticated when Kubernetes refuses the token", async () => {
    cluster.faultStatus = 401;

    const response = await find();

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
    });
    expectNoInternalText(response.body);
  });

  it("gives 500 with the status phrase, and the Kubernetes error in the log, for a fault of the cluster", async () => {
    cluster.faultStatus = 500;

    const response = await find();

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

  it("refuses a call with no namespace when the Portal has no default namespace", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "");

    expectInvalidInput(
      await find(),
      "The input is not valid. `namespace` is required: the Portal has no default namespace."
    );
  });

  it.each([
    [{}, "`name` is required."],
    [{ name: "" }, "`name` is required."],
    [{ name: "a".repeat(254) }, "`name` must have 253 or fewer characters."],
    [
      { name: "main", namespace: "Team_B" },
      "`namespace` has a format that is not valid.",
    ],
    [
      { name: "main", project: "api-server" },
      "`project` is not a known field.",
    ],
    [{ name: "main", search: "x" }, "`search` is not a known field."],
  ] as [Record<string, string>, string][])(
    "refuses the query %o with invalid_input",
    async (query, rule) => {
      expectInvalidInput(await find(query), `The input is not valid. ${rule}`);
    }
  );

  it("refuses a repeated `name`", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/rest/v1/branches?name=main&name=develop",
    });

    expectInvalidInput(
      response,
      "The input is not valid. `name` must be a string."
    );
  });

  it("gives 401 unauthenticated to a request with no session and no token", async () => {
    await app.close();
    ({ app, logLines } = await createRestTestApp("warn", null));

    const response = await find();

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
    });
  });
});

const SUCCEEDED = {
  type: "Succeeded",
  status: "True",
  reason: "Succeeded",
  message: "Tasks Completed: 1 (Failed: 0, Cancelled 0), Skipped: 0",
};
const RUNNING = { type: "Succeeded", status: "Unknown", reason: "Running" };
const FAILED = {
  type: "Succeeded",
  status: "False",
  reason: "Failed",
  message: "Tasks Completed: 1 (Failed: 1, Cancelled 0), Skipped: 0",
};

function resourceOf(project: string, branch: string): string {
  return `${project}-${branch.replaceAll("/", "-")}`;
}

function buildRun(
  project: string,
  branch: string,
  suffix: string,
  over: Partial<RunFixture> = {}
): RunFixture {
  const resource = resourceOf(project, branch);
  return {
    name: `build-${resource}-${suffix}`,
    creationTimestamp: "2026-12-10T10:00:00Z",
    labels: {
      "app.edp.epam.com/codebase": project,
      "app.edp.epam.com/codebasebranch": resource,
      "app.edp.epam.com/pipelinetype": "build",
    },
    git: {
      "app.edp.epam.com/git-branch": branch,
      "app.edp.epam.com/git-target-branch": branch,
      "app.edp.epam.com/git-change-number": "",
    },
    pipeline: "build-pipeline",
    condition: SUCCEEDED,
    startTime: "2026-12-10T10:00:01Z",
    completionTime: "2026-12-10T10:03:00Z",
    results: [{ name: "VCS_TAG", value: `${project}-1.0.0` }],
    ...over,
  };
}

function runningBuild(project: string, branch: string, suffix: string) {
  return buildRun(project, branch, suffix, {
    condition: RUNNING,
    completionTime: undefined,
    results: undefined,
  });
}

function failedBuild(project: string, branch: string, suffix: string) {
  const name = `build-${resourceOf(project, branch)}-${suffix}`;
  return buildRun(project, branch, suffix, {
    condition: FAILED,
    results: undefined,
    taskRuns: [
      {
        name: `${name}-test`,
        pipelineTask: "test",
        condition: { type: "Succeeded", status: "False", reason: "Failed" },
        startTime: "2026-12-10T10:01:00Z",
        completionTime: "2026-12-10T10:02:00Z",
        steps: [{ name: "unit", terminated: { exitCode: 1, reason: "Error" } }],
      },
    ],
  });
}

function addRuns(...runs: RunFixture[]): void {
  cluster.add(
    ...runs.flatMap((run) => [
      pipelineRunObject(run),
      ...(run.taskRuns ?? []).map((taskRun) => taskRunObject(run, taskRun)),
    ])
  );
}

function lastBuildRunOf(body: FindBody, project: string) {
  const item = body.items.find((candidate) => candidate.project === project);
  expect(item, `no item of ${project}`).toBeDefined();
  return item!.lastBuildRun as Record<string, unknown> | null;
}

describe("GET /rest/v1/branches: lastBuildRun, live runs", () => {
  it("gives a running, a failed and no Build run as `Running`, `Failed` with its failure cause, and null", async () => {
    addProjects("api-server", "web-ui", "docs");
    addBranch("api-server", "feature/x");
    addBranch("web-ui", "feature/x");
    addBranch("docs", "feature/x");
    addRuns(
      runningBuild("api-server", "feature/x", "aaaaa"),
      failedBuild("web-ui", "feature/x", "bbbbb")
    );

    const body = await page({ name: "feature/x" });

    expect(lastBuildRunOf(body, "api-server")).toMatchObject({
      name: "build-api-server-feature-x-aaaaa",
      project: "api-server",
      branch: "feature/x",
      type: "build",
      status: "Running",
      failureCause: null,
    });
    expect(lastBuildRunOf(body, "web-ui")).toMatchObject({
      name: "build-web-ui-feature-x-bbbbb",
      status: "Failed",
      failureCause: { task: "test", step: "unit", excerpt: null },
    });
    expect(lastBuildRunOf(body, "docs")).toBeNull();
  });

  it("gives the newest Build run of the Branch, also when an older run is still running", async () => {
    addProjects("api-server");
    addBranch("api-server", "main");
    addRuns(
      buildRun("api-server", "main", "aaaaa", {
        creationTimestamp: "2026-12-10T09:00:00Z",
      }),
      buildRun("api-server", "main", "ccccc", {
        creationTimestamp: "2026-12-10T11:00:00Z",
      }),
      {
        ...runningBuild("api-server", "main", "bbbbb"),
        creationTimestamp: "2026-12-10T08:00:00Z",
      }
    );

    const body = await page({ name: "main" });

    expect(lastBuildRunOf(body, "api-server")).toMatchObject({
      name: "build-api-server-main-ccccc",
      status: "Succeeded",
    });
  });

  it("gives null for a Branch that has only runs of another type, and never the run of another Branch or namespace", async () => {
    addProjects("api-server", "web-ui");
    addBranch("api-server", "main");
    addBranch("api-server", "develop");
    addBranch("web-ui", "main");
    addRuns(
      buildRun("api-server", "main", "rev01", {
        labels: {
          "app.edp.epam.com/codebase": "api-server",
          "app.edp.epam.com/codebasebranch": "api-server-main",
          "app.edp.epam.com/pipelinetype": "review",
        },
      }),
      buildRun("api-server", "develop", "ddddd"),
      buildRun("web-ui", "main", "wwwww", { namespace: "team-b" })
    );

    const body = await page({ name: "main" });

    expect(body.items.map((item) => item.lastBuildRun)).toEqual([null, null]);
  });

  it("gives the run that the PipelineRun read gives with `view=basic`, and the first run of the PipelineRun list", async () => {
    addProjects("api-server", "web-ui");
    addBranch("api-server", "main");
    addBranch("web-ui", "main");
    addRuns(
      buildRun("api-server", "main", "aaaaa"),
      failedBuild("web-ui", "main", "bbbbb"),
      buildRun("web-ui", "main", "ccccc", {
        creationTimestamp: "2026-12-10T08:00:00Z",
      })
    );

    const body = await page({ name: "main" });

    for (const { project, lastBuildRun } of body.items) {
      const run = lastBuildRun as { name: string };
      const read = await app.inject({
        method: "GET",
        url: `/rest/v1/pipelineruns/${run.name}`,
        query: { view: "basic" },
      });
      const listed = await app.inject({
        method: "GET",
        url: "/rest/v1/pipelineruns",
        query: {
          project,
          branch: "main",
          type: "build",
          limit: "1",
        },
      });
      expect(read.statusCode, read.body).toBe(200);
      expect(lastBuildRun).toStrictEqual(read.json());
      expect(
        (listed.json() as { items: { name: string }[] }).items[0].name
      ).toBe(run.name);
    }
  });

  it("lists the live Build runs of the namespace one time for the whole page", async () => {
    const projects = ["p-01", "p-02", "p-03", "p-04", "p-05"];
    addProjects(...projects);
    for (const project of projects) {
      addBranch(project, "main");
      addRuns(buildRun(project, "main", "aaaaa"));
    }

    const body = await page({ name: "main" });

    expect(body.items.map((item) => item.lastBuildRun)).toEqual(
      projects.map((project) =>
        expect.objectContaining({ project, status: "Succeeded" })
      )
    );
    const liveLists = k8s.listAllResources.mock.calls.filter(
      ([config]) => (config as { kind: string }).kind === "PipelineRun"
    );
    expect(liveLists).toHaveLength(1);
  });

  it("reads no run for a page with no Branch", async () => {
    addProjects("api-server");
    addBranch("api-server", "develop");
    addRuns(buildRun("api-server", "develop", "aaaaa"));

    await page({ name: "main" });

    expect(
      k8s.listAllResources.mock.calls.filter(
        ([config]) => (config as { kind: string }).kind === "PipelineRun"
      )
    ).toHaveLength(0);
  });

  it("gives null for a Branch just after its create, with no run", async () => {
    addProjects("api-server");
    addBranch("api-server", "main", { status: null });

    const body = await page({ name: "main" });

    expect(body.items).toEqual([
      expect.objectContaining({ status: null, lastBuildRun: null }),
    ]);
  });
});

function archiveBuild(
  run: RunFixture,
  status: "SUCCESS" | "FAILURE" = "SUCCESS"
): void {
  const createTime = run.creationTimestamp!;
  records.archive(run);
  results.archive({
    name: run.name,
    namespace: run.namespace,
    creationTimestamp: createTime,
    createTime,
    git: run.git,
    project: run.labels!["app.edp.epam.com/codebase"],
    type: "build",
    branchResource: run.labels!["app.edp.epam.com/codebasebranch"],
    pipeline: run.pipeline,
    status,
    startTime: run.startTime,
    completionTime: run.completionTime,
  });
}

function setRunHistory(
  state: "ready" | "notConfigured" | "unreachable" | "faulty"
): void {
  records.state = state;
  results.state = state;
}

function readRun(name: string) {
  return app.inject({
    method: "GET",
    url: `/rest/v1/pipelineruns/${name}`,
    query: { view: "basic" },
  });
}

/** Counts the calls of one run history client method; `onCall` runs at each call. */
function countRunHistoryCalls(
  method: "listResults" | "getRecord",
  onCall: () => void = () => undefined
): () => number {
  let calls = 0;
  const base = runHistoryPort.clientOf;
  runHistoryPort.clientOf = (namespace) => {
    const client = base(namespace) as Record<
      string,
      (...args: unknown[]) => Promise<unknown>
    >;
    return {
      ...client,
      [method]: (...args: unknown[]) => {
        calls++;
        onCall();
        return client[method](...args);
      },
    };
  };
  return () => calls;
}

describe("GET /rest/v1/branches: lastBuildRun, archived runs", () => {
  it("gives the archived Build run of a Branch with no live run, as the PipelineRun read gives it", async () => {
    addProjects("api-server");
    addBranch("api-server", "main");
    archiveBuild(buildRun("api-server", "main", "aaaaa"));

    const body = await page({ name: "main" });

    const lastBuildRun = lastBuildRunOf(body, "api-server");
    expect(lastBuildRun).toMatchObject({
      name: "build-api-server-main-aaaaa",
      status: "Succeeded",
      gitTag: "api-server-1.0.0",
    });
    expect(lastBuildRun).toStrictEqual(
      (await readRun("build-api-server-main-aaaaa")).json()
    );
  });

  it("gives the failure cause of an archived failed run, with the excerpt of its log", async () => {
    addProjects("api-server");
    addBranch("api-server", "main");
    const failed = failedBuild("api-server", "main", "aaaaa");
    failed.taskRuns![0].log = [
      "[unit] unit line 1",
      "[unit] npm ERR! Test failed.",
      "",
    ].join("\n");
    archiveBuild(failed, "FAILURE");

    const body = await page({ name: "main" });

    expect(lastBuildRunOf(body, "api-server")).toMatchObject({
      status: "Failed",
      failureCause: {
        task: "test",
        step: "unit",
        excerpt: "unit line 1\nnpm ERR! Test failed.",
      },
    });
  });

  it("gives the newest of a live and an archived run, whichever store holds it", async () => {
    addProjects("api-server", "web-ui");
    addBranch("api-server", "main");
    addBranch("web-ui", "main");
    addRuns(
      buildRun("api-server", "main", "live01", {
        creationTimestamp: "2026-12-10T09:00:00Z",
      }),
      buildRun("web-ui", "main", "live02", {
        creationTimestamp: "2026-12-10T11:00:00Z",
      })
    );
    archiveBuild(
      buildRun("api-server", "main", "arch01", {
        creationTimestamp: "2026-12-10T11:00:00Z",
      })
    );
    archiveBuild(
      buildRun("web-ui", "main", "arch02", {
        creationTimestamp: "2026-12-10T09:00:00Z",
      })
    );

    const body = await page({ name: "main" });

    expect(lastBuildRunOf(body, "api-server")).toMatchObject({
      name: "build-api-server-main-arch01",
    });
    expect(lastBuildRunOf(body, "web-ui")).toMatchObject({
      name: "build-web-ui-main-live02",
    });
  });

  it("gives null for a Branch whose archived runs belong to another Branch", async () => {
    addProjects("api-server");
    addBranch("api-server", "main");
    addBranch("api-server", "develop");
    archiveBuild(buildRun("api-server", "develop", "aaaaa"));

    const body = await page({ name: "main" });

    expect(lastBuildRunOf(body, "api-server")).toBeNull();
  });
});

describe("GET /rest/v1/branches: run history that gives less", () => {
  function addLiveAndArchivedOnly(): void {
    addProjects("api-server", "web-ui");
    addBranch("api-server", "main");
    addBranch("web-ui", "main");
    addRuns(buildRun("api-server", "main", "live01"));
    archiveBuild(buildRun("web-ui", "main", "arch01"));
  }

  it("gives the live runs and `notConfigured` when the run history has no address, with no fault in the log", async () => {
    addLiveAndArchivedOnly();
    setRunHistory("notConfigured");

    const response = await find({ name: "main" });

    expect(response.statusCode, response.body).toBe(200);
    const body = response.json() as FindBody;
    expect(body.archive).toBe("notConfigured");
    expect(lastBuildRunOf(body, "api-server")).toMatchObject({
      name: "build-api-server-main-live01",
    });
    expect(lastBuildRunOf(body, "web-ui")).toBeNull();
    expect(
      logLinesOf(logLines, response).filter((line) =>
        line.includes('"level":40')
      )
    ).toEqual([]);
  });

  it.each(["unreachable", "faulty"] as const)(
    "gives the live runs and `unreachable` when the run history is %s, with a fault in the log under the request id",
    async (state) => {
      addLiveAndArchivedOnly();
      setRunHistory(state);

      const response = await find({ name: "main" });

      expect(response.statusCode, response.body).toBe(200);
      const body = response.json() as FindBody;
      expect(body.archive).toBe("unreachable");
      expect(lastBuildRunOf(body, "api-server")).toMatchObject({
        name: "build-api-server-main-live01",
      });
      expect(lastBuildRunOf(body, "web-ui")).toBeNull();
      expectNoInternalText(response.body);
      expect(
        logLinesOf(logLines, response).some((line) =>
          line.includes('"level":40')
        )
      ).toBe(true);
    }
  );

  const LISTED_ONLY = {
    name: "build-api-server-main-aaaaa",
    creationTimestamp: "2026-12-10T10:00:00Z",
    project: "api-server",
    type: "build",
    branchResource: "api-server-main",
    status: "SUCCESS",
  } as const;

  it("gives null, with a fault in the log, for a run that the list found and the run history does not hold", async () => {
    addProjects("api-server");
    addBranch("api-server", "main");
    results.archive(LISTED_ONLY);

    const response = await find({ name: "main" });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      items: [{ lastBuildRun: null }],
      archive: "ready",
    });
    expect(
      logLineOf(logLines, response, "last Build run is null")
    ).toBeDefined();
  });

  it("gives null and `unreachable` for a run that the list found and the read cannot get from the run history", async () => {
    addProjects("api-server");
    addBranch("api-server", "main");
    results.archive(LISTED_ONLY);
    records.state = "unreachable";

    const response = await find({ name: "main" });

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      items: [{ lastBuildRun: null }],
      archive: "unreachable",
    });
    expectNoInternalText(response.body);
  });

  it("stops the run history reads of the call after the first Branch that finds the run history down", async () => {
    const projects = Array.from(
      { length: 30 },
      (_, i) => `p-${String(i).padStart(2, "0")}`
    );
    addProjects(...projects);
    for (const project of projects) {
      addBranch(project, "main");
      archiveBuild(buildRun(project, "main", "aaaaa"));
    }
    setRunHistory("unreachable");
    const listCalls = countRunHistoryCalls("listResults");

    const response = await find({ name: "main", limit: "30" });

    expect(response.statusCode, response.body).toBe(200);
    const body = response.json() as FindBody;
    expect(body.items).toHaveLength(30);
    expect(body.archive).toBe("unreachable");
    expect(listCalls()).toBeGreaterThan(0);
    expect(listCalls()).toBeLessThanOrEqual(LAST_BUILD_RUN_CONCURRENCY);
  });

  it("reads no run history for an ended live run once the run history is found down", async () => {
    const projects = Array.from(
      { length: 12 },
      (_, i) => `p-${String(i).padStart(2, "0")}`
    );
    addProjects(...projects);
    for (const project of projects) {
      addBranch(project, "main");
      addRuns(
        buildRun(project, "main", "aaaaa", {
          stored: { resultUid: randomUUID(), recordUid: randomUUID() },
        })
      );
    }
    setRunHistory("unreachable");
    const recordReads = countRunHistoryCalls("getRecord");

    const response = await find({ name: "main", limit: "12" });

    expect(response.statusCode, response.body).toBe(200);
    const body = response.json() as FindBody;
    expect(body.archive).toBe("unreachable");
    expect(body.items.every((item) => item.lastBuildRun !== null)).toBe(true);
    expect(recordReads()).toBe(0);
  });

  it("stops the run history reads of the call at its time limit, and gives `unreachable`", async () => {
    const projects = Array.from(
      { length: 30 },
      (_, i) => `p-${String(i).padStart(2, "0")}`
    );
    addProjects(...projects);
    for (const project of projects) {
      addBranch(project, "main");
      archiveBuild(buildRun(project, "main", "aaaaa"));
    }
    const realNow = Date.now.bind(Date);
    let skewMs = 0;
    const clock = vi
      .spyOn(Date, "now")
      .mockImplementation(() => realNow() + skewMs);
    const listCalls = countRunHistoryCalls("listResults", () => {
      skewMs = LAST_BUILD_RUNS_HISTORY_BUDGET_MS + 1;
    });

    try {
      const response = await find({ name: "main", limit: "30" });

      expect(response.statusCode, response.body).toBe(200);
      const body = response.json() as FindBody;
      expect(body.items).toHaveLength(30);
      expect(body.archive).toBe("unreachable");
      expect(listCalls()).toBeGreaterThan(0);
      expect(listCalls()).toBeLessThanOrEqual(LAST_BUILD_RUN_CONCURRENCY);
    } finally {
      clock.mockRestore();
    }
  });

  it("reads a limited number of Branches at one time", async () => {
    const projects = Array.from(
      { length: 24 },
      (_, i) => `p-${String(i).padStart(2, "0")}`
    );
    addProjects(...projects);
    for (const project of projects) {
      addBranch(project, "main");
      archiveBuild(buildRun(project, "main", "aaaaa"));
    }
    records.latencyMs = 5;

    const body = await page({ name: "main", limit: "24" });

    expect(body.items.every((item) => item.lastBuildRun !== null)).toBe(true);
    expect(records.maxInFlight).toBeGreaterThan(1);
    expect(records.maxInFlight).toBeLessThanOrEqual(LAST_BUILD_RUN_CONCURRENCY);
  });
});

describe("GET /rest/v1/branches: errors of the run stores", () => {
  it("gives 403 permission_denied for PipelineRuns to a Caller who can list Projects and Branches and not PipelineRuns", async () => {
    addProjects("api-server");
    addBranch("api-server", "main");
    cluster.forbiddenKinds.add("PipelineRun");

    const response = await find({ name: "main" });

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "FORBIDDEN",
      reason: "permission_denied",
      message: `The Caller has no permission to list PipelineRuns in the namespace edp. ${PERMISSION_ADVICE}`,
    });
    expectNoInternalText(response.body);
  });

  it("gives 403 permission_denied for TaskRuns when the newest run failed and the Caller cannot list TaskRuns", async () => {
    addProjects("api-server");
    addBranch("api-server", "main");
    addRuns(failedBuild("api-server", "main", "aaaaa"));
    cluster.forbiddenKinds.add("TaskRun");

    const response = await find({ name: "main" });

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      reason: "permission_denied",
      message: expect.stringContaining("list TaskRuns in the namespace edp"),
    });
  });

  it("gives 403 permission_denied for TaskRuns also when the newest run succeeded and has no commit annotation", async () => {
    addProjects("api-server");
    addBranch("api-server", "main");
    addRuns(buildRun("api-server", "main", "aaaaa"));
    cluster.forbiddenKinds.add("TaskRun");

    const response = await find({ name: "main" });

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      reason: "permission_denied",
      message: expect.stringContaining("list TaskRuns in the namespace edp"),
    });
  });

  it("gives 500 with the status phrase, and the Kubernetes error in the log, for a fault of the PipelineRun list", async () => {
    addProjects("api-server");
    addBranch("api-server", "main");
    cluster.faultKinds.set("PipelineRun", 500);

    const response = await find({ name: "main" });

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
