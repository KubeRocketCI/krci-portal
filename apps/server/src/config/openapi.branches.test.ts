import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import {
  codebaseBranchObject,
  codebaseObject,
  FakeResources,
  staleCondition,
  type CodebaseBranchFixture,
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

function list(project: string, query: Record<string, string> = {}) {
  return app.inject({
    method: "GET",
    url: `/rest/v1/projects/${project}/branches`,
    query,
  });
}

/** `branch` is the encoded path segment: each slash is `%2F`. */
function read(
  project: string,
  branch: string,
  query: Record<string, string> = {}
) {
  return app.inject({
    method: "GET",
    url: `/rest/v1/projects/${project}/branches/${branch}`,
    query,
  });
}

interface ListBody {
  items: { name: string }[];
  nextCursor: string | null;
}

async function page(
  project: string,
  query: Record<string, string> = {}
): Promise<ListBody> {
  const response = await list(project, query);
  expect(response.statusCode, response.body).toBe(200);
  return response.json() as ListBody;
}

const MAIN = {
  name: "main",
  project: "go-app",
  default: true,
  release: false,
  version: null,
  buildPipeline: "gitlab-go-gin-app-build-default",
  reviewPipeline: "gitlab-go-gin-app-review",
  securityPipeline: null,
  lastSuccessfulBuild: null,
  status: "created",
  message: null,
  available: true,
  stale: false,
  portalUrl: "http://localhost:8000/c/main/projects/edp/go-app?tab=branches",
};

function addGoApp(main: Partial<CodebaseBranchFixture> = {}) {
  cluster.add(
    codebaseObject({ name: "go-app" }),
    codebaseBranchObject({
      name: "go-app-main",
      project: "go-app",
      branch: "main",
      ...main,
    })
  );
}

describe("GET /rest/v1/projects/:project/branches", () => {
  it("gives the Branches of the Project, sorted by the Git branch name, with no total count", async () => {
    addGoApp();
    cluster.add(
      codebaseBranchObject({
        name: "go-app-develop-x7k2p",
        project: "go-app",
        branch: "develop",
      }),
      codebaseObject({ name: "java-lib" }),
      codebaseBranchObject({
        name: "java-lib-main",
        project: "java-lib",
        branch: "main",
      }),
      codebaseBranchObject({
        name: "java-lib-hotfix",
        project: "java-lib",
        branch: "hotfix",
      }),
      codebaseObject({ name: "go-app", namespace: "team-b" }),
      codebaseBranchObject({
        name: "go-app-team-b-only",
        project: "go-app",
        branch: "team-b-only",
        namespace: "team-b",
      })
    );

    const response = await list("go-app");

    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(Object.keys(body).sort()).toEqual(["items", "nextCursor"]);
    expect(body.nextCursor).toBeNull();
    expect(body.items.map((item: { name: string }) => item.name)).toEqual([
      "develop",
      "main",
    ]);
    expect(body.items[1]).toEqual(MAIN);
  });

  it("gives `default` true only for the default Branch of the Project", async () => {
    cluster.add(
      codebaseObject({ name: "go-app", defaultBranch: "develop" }),
      codebaseBranchObject({
        name: "go-app-main",
        project: "go-app",
        branch: "main",
      }),
      codebaseBranchObject({
        name: "go-app-develop",
        project: "go-app",
        branch: "develop",
      })
    );

    const response = await list("go-app");

    expect(
      response
        .json()
        .items.map((item: { name: string; default: boolean }) => [
          item.name,
          item.default,
        ])
    ).toEqual([
      ["develop", true],
      ["main", false],
    ]);
  });

  it("gives a Branch just after create, with no status, as not available", async () => {
    addGoApp({ status: null });

    const response = await list("go-app");

    expect(response.statusCode).toBe(200);
    expect(response.json().items).toEqual([
      { ...MAIN, status: null, available: false },
    ]);
  });

  it.each(["initialized", "in_progress", "failed"])(
    "gives a Branch with the status %s as not available",
    async (status) => {
      addGoApp({
        status: {
          action: "init",
          failureCount: 0,
          lastTimeUpdated: "2026-12-10T09:15:39Z",
          result: "success",
          status,
          username: "system",
          value: "inactive",
        },
      });

      const response = await list("go-app");

      expect(response.json().items).toEqual([
        { ...MAIN, status, available: false },
      ]);
    }
  );

  it("gives the detailed message of a failed Branch", async () => {
    addGoApp({
      status: {
        action: "init",
        detailedMessage: "failed to create the branch in the Git server",
        failureCount: 4,
        lastTimeUpdated: "2026-12-10T09:15:39Z",
        result: "error",
        status: "failed",
        username: "system",
        value: "failed",
      },
    });

    const response = await list("go-app");

    expect(response.json().items).toEqual([
      {
        ...MAIN,
        status: "failed",
        message: "failed to create the branch in the Git server",
        available: false,
      },
    ]);
  });

  it("gives the version, the three pipelines and the last successful build of a release Branch", async () => {
    cluster.add(
      codebaseObject({ name: "go-app", versioningType: "semver" }),
      codebaseBranchObject({
        name: "go-app-release-1.4-q9w8e",
        project: "go-app",
        branch: "release/1.4",
        release: true,
        version: "1.4.0-RC",
        pipelines: {
          build: "gitlab-go-gin-app-build-semver",
          review: "gitlab-go-gin-app-review",
          security: "gitlab-go-gin-app-security",
        },
        status: {
          action: "ci_configuration",
          build: "7",
          failureCount: 0,
          git: "branch-created",
          lastSuccessfulBuild: "6",
          lastTimeUpdated: "2026-12-10T09:15:39Z",
          result: "success",
          status: "created",
          username: "system",
          value: "active",
          versionHistory: ["1.4.0-RC"],
        },
      })
    );

    const response = await list("go-app");

    expect(response.json().items).toEqual([
      {
        ...MAIN,
        name: "release/1.4",
        default: false,
        release: true,
        version: "1.4.0-RC",
        buildPipeline: "gitlab-go-gin-app-build-semver",
        reviewPipeline: "gitlab-go-gin-app-review",
        securityPipeline: "gitlab-go-gin-app-security",
        lastSuccessfulBuild: "6",
      },
    ]);
  });

  it("gives null for each pipeline of a Branch with no pipelines, and for a field that holds an empty text", async () => {
    addGoApp({
      pipelines: null,
      version: "",
      status: {
        action: "ci_configuration",
        detailedMessage: "",
        failureCount: 0,
        lastSuccessfulBuild: "",
        lastTimeUpdated: "2026-12-10T09:15:39Z",
        result: "success",
        status: "created",
        username: "system",
        value: "active",
      },
    });

    const response = await list("go-app");

    expect(response.json().items).toEqual([
      { ...MAIN, buildPipeline: null, reviewPipeline: null },
    ]);
  });

  it("leaves out a Branch resource whose label names the Project and whose spec names a different Project, and one with no label", async () => {
    addGoApp();
    cluster.add(
      codebaseObject({ name: "java-lib" }),
      codebaseBranchObject({
        name: "java-lib-hotfix",
        project: "java-lib",
        branch: "hotfix",
        labelProject: "go-app",
      }),
      codebaseBranchObject({
        name: "go-app-manifest",
        project: "go-app",
        branch: "manifest",
        labelProject: null,
      })
    );

    const response = await list("go-app");
    const read = await app.inject({
      method: "GET",
      url: "/rest/v1/projects/go-app/branches/hotfix",
    });

    expect(response.json().items).toEqual([MAIN]);
    expect(read.statusCode).toBe(404);
    expect((read.json() as RestErrorBody).error.reason).toBe(
      "branch_not_found"
    );
  });

  it("gives 200 with an empty list for a Project with no Branch", async () => {
    cluster.add(
      codebaseObject({ name: "go-app" }),
      codebaseObject({ name: "java-lib" }),
      codebaseBranchObject({
        name: "java-lib-main",
        project: "java-lib",
        branch: "main",
      })
    );

    const response = await list("go-app");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [], nextCursor: null });
  });

  it("reads the Project of the namespace in the query", async () => {
    addGoApp();
    cluster.add(
      codebaseObject({ name: "go-app", namespace: "team-b" }),
      codebaseBranchObject({
        name: "go-app-team-b-only",
        project: "go-app",
        branch: "team-b-only",
        namespace: "team-b",
      })
    );

    const response = await list("go-app", { namespace: "team-b" });

    expect(response.json().items).toEqual([
      {
        ...MAIN,
        name: "team-b-only",
        default: false,
        portalUrl:
          "http://localhost:8000/c/main/projects/team-b/go-app?tab=branches",
      },
    ]);
  });

  it("gives a null portalUrl when the Portal has no cluster name", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAME", "");
    addGoApp();

    const response = await list("go-app");

    expect(response.json().items).toEqual([{ ...MAIN, portalUrl: null }]);
  });
});

function addBranches(count: number): string[] {
  const branchNames = Array.from(
    { length: count },
    (_, i) => `feature/${String(i + 1).padStart(3, "0")}`
  );
  cluster.add(
    codebaseObject({ name: "go-app" }),
    ...branchNames.map((branch, i) =>
      codebaseBranchObject({
        // The resource names are in the opposite order of the Git branch names.
        name: `go-app-${String(count - i).padStart(3, "0")}`,
        project: "go-app",
        branch,
      })
    )
  );
  return branchNames;
}

describe("GET /rest/v1/projects/:project/branches: stale Branch", () => {
  const FEATURE = { ...MAIN, name: "feature", default: false };

  function addFeature(feature: Partial<CodebaseBranchFixture>) {
    addGoApp();
    cluster.add(
      codebaseBranchObject({
        name: "go-app-feature",
        project: "go-app",
        branch: "feature",
        ...feature,
      })
    );
  }

  async function feature() {
    const response = await read("go-app", "feature");
    expect(response.statusCode, response.body).toBe(200);
    return response.json();
  }

  it("gives a created Branch with the Stale condition True and the label as stale and not available, with the message of the condition", async () => {
    addFeature({ staleMark: { label: true, condition: staleCondition(true) } });

    const body = await feature();

    expect(body).toEqual({
      ...FEATURE,
      status: "created",
      message: "Branch was not found in the git repository",
      available: false,
      stale: true,
    });
    expect((await page("go-app")).items).toEqual([body, MAIN]);
  });

  it("gives the message of a stale Branch that a Deployment uses", async () => {
    addFeature({
      staleMark: {
        label: true,
        condition: staleCondition(true, "CDPipeline demo (inputDockerStreams)"),
      },
    });

    expect(await feature()).toMatchObject({
      message:
        "Branch was not found in the git repository; retained because it is used by CDPipeline demo (inputDockerStreams)",
      available: false,
      stale: true,
    });
  });

  it("gives a Branch with the stale label and no Stale condition as stale, with no message", async () => {
    addFeature({ staleMark: { label: true } });

    expect(await feature()).toEqual({
      ...FEATURE,
      message: null,
      available: false,
      stale: true,
    });
  });

  it("gives a Branch with the Stale condition False as available, also with a stale label that the operator did not remove", async () => {
    addFeature({
      staleMark: { label: true, condition: staleCondition(false) },
    });

    expect(await feature()).toEqual(FEATURE);
  });

  it("gives the default Branch with the stale mark as available and not stale", async () => {
    addGoApp({ staleMark: { label: true, condition: staleCondition(true) } });

    expect((await page("go-app")).items).toEqual([MAIN]);
  });

  it("gives a stale Branch whose status is not created the detailed message of the status", async () => {
    addFeature({
      status: {
        action: "ci_configuration",
        conditions: [staleCondition(true)],
        detailedMessage: "failed to push the CI configuration",
        failureCount: 1,
        lastTimeUpdated: "2026-12-10T09:15:39Z",
        result: "error",
        status: "failed",
        username: "system",
        value: "failed",
      },
    });

    expect(await feature()).toEqual({
      ...FEATURE,
      status: "failed",
      message: "failed to push the CI configuration",
      available: false,
      stale: true,
    });
  });
});

describe("GET /rest/v1/projects/:project/branches: pages", () => {
  it("gives 50 Branches and a cursor with no limit", async () => {
    const all = addBranches(51);

    const body = await page("go-app");

    expect(body.items.map((item) => item.name)).toEqual(all.slice(0, 50));
    expect(body.nextCursor).toEqual(expect.any(String));
  });

  it("gives 100 Branches with the largest limit", async () => {
    const all = addBranches(101);

    const body = await page("go-app", { limit: "100" });

    expect(body.items.map((item) => item.name)).toEqual(all.slice(0, 100));
    expect(body.nextCursor).toEqual(expect.any(String));
  });

  it("gives no cursor when the last Branch is the last item of the page", async () => {
    addBranches(4);

    const first = await page("go-app", { limit: "2" });
    const second = await page("go-app", {
      limit: "2",
      cursor: first.nextCursor!,
    });

    expect(first.items.map((item) => item.name)).toEqual([
      "feature/001",
      "feature/002",
    ]);
    expect(second.items.map((item) => item.name)).toEqual([
      "feature/003",
      "feature/004",
    ]);
    expect(second.nextCursor).toBeNull();
  });

  it("gives each of 205 Branches one time, in the order of the Git branch names, on three pages", async () => {
    const all = addBranches(205);
    const pages: string[][] = [];
    let cursor: string | null = null;

    do {
      const body: ListBody = await page(
        "go-app",
        cursor ? { limit: "100", cursor } : { limit: "100" }
      );
      pages.push(body.items.map((item) => item.name));
      cursor = body.nextCursor;
    } while (cursor && pages.length < 5);

    expect(pages.map((branchNames) => branchNames.length)).toEqual([
      100, 100, 5,
    ]);
    expect(pages.flat()).toEqual(all);
  });

  it("gives the names with a hyphen, a dot, a slash and a letter case in the order of their code units, across pages", async () => {
    cluster.add(
      codebaseObject({ name: "go-app" }),
      ...["release1", "release/1", "Release", "release.1", "release-1"].map(
        (branch, i) =>
          codebaseBranchObject({
            name: `go-app-${i}`,
            project: "go-app",
            branch,
          })
      )
    );

    const first = await page("go-app", { limit: "3" });
    const second = await page("go-app", {
      limit: "3",
      cursor: first.nextCursor!,
    });

    expect(first.items.map((item) => item.name)).toEqual([
      "Release",
      "release-1",
      "release.1",
    ]);
    expect(second.items.map((item) => item.name)).toEqual([
      "release/1",
      "release1",
    ]);
  });

  it("gives two Branch resources with one Git branch name on two pages, one time each", async () => {
    addGoApp();
    cluster.add(
      codebaseBranchObject({
        name: "go-app-main-copy",
        project: "go-app",
        branch: "main",
        version: "copy",
      }),
      codebaseBranchObject({
        name: "go-app-zzz",
        project: "go-app",
        branch: "next",
      })
    );
    const versions: (string | null)[] = [];
    let cursor: string | undefined;

    for (let call = 0; call < 3; call++) {
      const response = await list(
        "go-app",
        cursor ? { limit: "1", cursor } : { limit: "1" }
      );
      const body = response.json();
      expect(body.items).toHaveLength(1);
      versions.push(`${body.items[0].name} ${body.items[0].version}`);
      cursor = body.nextCursor ?? undefined;
    }

    expect(versions).toEqual(["main null", "main copy", "next null"]);
    expect(cursor).toBeUndefined();
  });

  it("continues after the cursor place when the cluster changes between two pages", async () => {
    addBranches(4);
    const first = await page("go-app", { limit: "2" });

    cluster.remove("CodebaseBranch", "go-app-003");
    cluster.add(
      codebaseBranchObject({
        name: "go-app-new-a",
        project: "go-app",
        branch: "feature/000",
      }),
      codebaseBranchObject({
        name: "go-app-new-b",
        project: "go-app",
        branch: "feature/002-b",
      })
    );
    const second = await page("go-app", {
      limit: "5",
      cursor: first.nextCursor!,
    });

    expect(second.items.map((item) => item.name)).toEqual([
      "feature/002-b",
      "feature/003",
      "feature/004",
    ]);
  });

  it.each([
    ["0", "`limit` must be 1 or more."],
    ["101", "`limit` must be 100 or less."],
    ["-1", "`limit` must be 1 or more."],
    ["1.5", "`limit` must be an integer."],
    ["ten", "`limit` must be a number."],
  ])("refuses limit %s with invalid_input", async (limit, rule) => {
    addBranches(2);

    expectInvalidInput(
      await list("go-app", { limit }),
      `The input is not valid. ${rule}`
    );
  });

  it("takes the cursor of a list with no namespace in a call that gives the default namespace", async () => {
    addBranches(3);
    const first = await page("go-app", { limit: "2" });

    const second = await page("go-app", {
      limit: "2",
      namespace: "edp",
      cursor: first.nextCursor!,
    });

    expect(second.items.map((item) => item.name)).toEqual(["feature/003"]);
  });

  it("refuses a cursor that is not the nextCursor of this list, with invalid_input", async () => {
    addBranches(3);
    cluster.add(
      codebaseObject({ name: "java-lib" }),
      codebaseBranchObject({
        name: "java-lib-main",
        project: "java-lib",
        branch: "main",
      }),
      codebaseObject({ name: "go-app", namespace: "team-b" })
    );
    const { nextCursor } = await page("go-app", { limit: "1" });
    const projects = await app.inject({
      method: "GET",
      url: "/rest/v1/projects",
      query: { limit: "1" },
    });
    const projectsCursor = (projects.json() as ListBody).nextCursor!;

    for (const [project, query] of [
      ...forgedCursors(nextCursor!, [[], [7], ["main", "main"]]).map(
        (cursor) => ["go-app", { cursor }]
      ),
      ["go-app", { cursor: projectsCursor }],
      ["go-app", { cursor: nextCursor!, namespace: "team-b" }],
      ["java-lib", { cursor: nextCursor! }],
    ] as [string, Record<string, string>][]) {
      expectInvalidInput(
        await list(project, query),
        "The input is not valid. `cursor` is not the nextCursor of a list with the same filters."
      );
    }
  });

  it("refuses a cursor that is not valid before the read of the cluster", async () => {
    cluster.callerHasRbac = false;

    expectInvalidInput(
      await list("go-app", { cursor: "not-a-cursor" }),
      "The input is not valid. `cursor` is not the nextCursor of a list with the same filters."
    );
  });
});

describe("GET /rest/v1/projects/:project/branches: errors", () => {
  it("gives 404 project_not_found with the Project and the namespace, also when a Branch resource names the Project", async () => {
    cluster.add(
      codebaseObject({ name: "go-app", namespace: "team-b" }),
      codebaseBranchObject({
        name: "go-app-main",
        project: "go-app",
        branch: "main",
      })
    );

    const response = await list("go-app");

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

  it("gives 403 permission_denied for Projects to a Caller with no permission, also for a Project that does not exist", async () => {
    addGoApp();
    cluster.callerHasRbac = false;

    for (const project of ["go-app", "ghost"]) {
      const response = await list(project);

      expect(response.statusCode).toBe(403);
      expect((response.json() as RestErrorBody).error).toEqual({
        code: "FORBIDDEN",
        reason: "permission_denied",
        message: `The Caller has no permission to get Projects in the namespace edp. ${PERMISSION_ADVICE}`,
      });
      expectNoInternalText(response.body);
      expect(
        logLineOf(logLines, response, "cannot get resource")
      ).toBeDefined();
    }
  });

  it("gives 403 permission_denied for Branches to a Caller who can read the Project and not its Branches", async () => {
    addGoApp();
    cluster.forbiddenKinds.add("CodebaseBranch");

    const response = await list("go-app");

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

    const response = await list("go-app");

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
    });
    expectNoInternalText(response.body);
  });

  it("gives 500 with the status phrase, and the Kubernetes error in the log, for a fault of the cluster", async () => {
    cluster.faultStatus = 500;

    const response = await list("go-app");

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
      await list("go-app"),
      "The input is not valid. `namespace` is required: the Portal has no default namespace."
    );
  });

  it.each([
    ["Go_App", {}, "`project` has a format that is not valid."],
    ["a".repeat(254), {}, "`project` must have 253 or fewer characters."],
    [
      "go-app",
      { namespace: "Team_B" },
      "`namespace` has a format that is not valid.",
    ],
    ["go-app", { search: "main" }, "`search` is not a known field."],
    ["go-app", { type: "release" }, "`type` is not a known field."],
    ["go-app", { branch: "main" }, "`branch` is not a known field."],
  ] as [string, Record<string, string>, string][])(
    "refuses the Project %s with the query %o, with invalid_input",
    async (project, query, rule) => {
      expectInvalidInput(
        await list(project, query),
        `The input is not valid. ${rule}`
      );
    }
  );

  it("gives 401 unauthenticated to a request with no session and no token", async () => {
    await app.close();
    ({ app, logLines } = await createRestTestApp("warn", null));

    const response = await list("go-app");

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
    });
  });
});

describe("GET /rest/v1/projects/:project/branches/:branch", () => {
  it("gives the object that the list gives for the Branch", async () => {
    addGoApp();

    const response = await read("go-app", "main");
    const listed = await page("go-app");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(MAIN);
    expect(listed.items).toEqual([response.json()]);
  });

  it.each([
    ["one slash", "feature%2Flogin", "feature/login"],
    ["two slashes", "release%2F2026%2Fq4", "release/2026/q4"],
    ["a lower-case escape", "feature%2flogin", "feature/login"],
    ["a dot and a hyphen", "release-1.4", "release-1.4"],
  ])("reads a Branch whose name has %s", async (_, segment, branch) => {
    addGoApp();
    cluster.add(
      codebaseBranchObject({
        name: "go-app-other-3f9d1",
        project: "go-app",
        branch,
      })
    );

    const response = await read("go-app", segment);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ ...MAIN, name: branch, default: false });
  });

  it("decodes the Branch one time: `%252F` is a percent sign, not a slash", async () => {
    addGoApp();
    cluster.add(
      codebaseBranchObject({
        name: "go-app-slash",
        project: "go-app",
        branch: "odd/name",
        version: "slash",
      }),
      codebaseBranchObject({
        name: "go-app-percent",
        project: "go-app",
        branch: "odd%2Fname",
        version: "percent",
      })
    );

    const response = await read("go-app", "odd%252Fname");

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      name: "odd%2Fname",
      version: "percent",
    });
  });

  it("gives 404 with no tag for a Branch whose slash is not encoded", async () => {
    addGoApp();
    cluster.add(
      codebaseBranchObject({
        name: "go-app-feature-login",
        project: "go-app",
        branch: "feature/login",
      })
    );

    const response = await read("go-app", "feature/login");

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "NOT_FOUND",
      message: "Not Found",
    });
  });

  it("reads the Branch of the namespace in the query", async () => {
    addGoApp();
    cluster.add(
      codebaseObject({ name: "go-app", namespace: "team-b" }),
      codebaseBranchObject({
        name: "go-app-main",
        project: "go-app",
        branch: "main",
        namespace: "team-b",
        status: null,
      })
    );

    const response = await read("go-app", "main", { namespace: "team-b" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ...MAIN,
      status: null,
      available: false,
      portalUrl:
        "http://localhost:8000/c/main/projects/team-b/go-app?tab=branches",
    });
  });

  it("gives 404 branch_not_found with the Project and the Branch, also when a different Project has the Git branch name", async () => {
    addGoApp();
    cluster.add(
      codebaseObject({ name: "java-lib" }),
      codebaseBranchObject({
        name: "java-lib-release-1.4",
        project: "java-lib",
        branch: "release/1.4",
      })
    );

    const response = await read("go-app", "release%2F1.4");

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "NOT_FOUND",
      reason: "branch_not_found",
      message: "The Project go-app has no Branch release/1.4.",
    });
    expect(
      logLineOf(
        logLines,
        response,
        "branch 'release/1.4' of codebase 'go-app' not found"
      )
    ).toBeDefined();
  });

  it("keeps the tag and sends the status phrase for a Branch name that is not a public name", async () => {
    addGoApp();

    const response = await read("go-app", "feature%2Fo'brien%7Bx%7D");

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "NOT_FOUND",
      reason: "branch_not_found",
      message: "Not Found",
    });
  });

  it("does not take the name of the Branch resource as the Branch", async () => {
    addGoApp();

    const response = await read("go-app", "go-app-main");

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error.reason).toBe(
      "branch_not_found"
    );
  });

  it("gives 404 project_not_found, not branch_not_found, below a Project that does not exist", async () => {
    cluster.add(
      codebaseBranchObject({
        name: "go-app-main",
        project: "go-app",
        branch: "main",
      })
    );

    const response = await read("go-app", "main");

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "NOT_FOUND",
      reason: "project_not_found",
      message: "The namespace edp has no Project go-app.",
    });
  });

  it("gives 409 branch_ambiguous for two Branch resources with one Git branch name, as the build call does", async () => {
    addGoApp();
    cluster.add(
      codebaseBranchObject({
        name: "go-app-main-copy",
        project: "go-app",
        branch: "main",
      })
    );

    const response = await read("go-app", "main");

    expect(response.statusCode).toBe(409);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "CONFLICT",
      reason: "branch_ambiguous",
      message:
        "More than one Branch resource of the Project go-app has the Git branch main. " +
        "A platform administrator removes the duplicate.",
    });
  });

  it("gives 403 permission_denied for Projects to a Caller with no permission, also for a Branch that does not exist", async () => {
    addGoApp();
    cluster.callerHasRbac = false;

    for (const branch of ["main", "ghost"]) {
      const response = await read("go-app", branch);

      expect(response.statusCode).toBe(403);
      expect((response.json() as RestErrorBody).error).toEqual({
        code: "FORBIDDEN",
        reason: "permission_denied",
        message: `The Caller has no permission to get Projects in the namespace edp. ${PERMISSION_ADVICE}`,
      });
      expectNoInternalText(response.body);
    }
  });

  it("gives 403 permission_denied for Branches to a Caller who can read the Project and not its Branches", async () => {
    addGoApp();
    cluster.forbiddenKinds.add("CodebaseBranch");

    const response = await read("go-app", "main");

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "FORBIDDEN",
      reason: "permission_denied",
      message: `The Caller has no permission to list Branches in the namespace edp. ${PERMISSION_ADVICE}`,
    });
    expectNoInternalText(response.body);
    expect(logLineOf(logLines, response, "cannot list resource")).toBeDefined();
  });

  it.each([
    [
      "a Branch of 254 characters",
      "go-app",
      "a".repeat(254),
      {},
      "`branch` must have 253 or fewer characters.",
    ],
    [
      "a Project that is not a Kubernetes name",
      "Go_App",
      "main",
      {},
      "`project` has a format that is not valid.",
    ],
    [
      "a list field",
      "go-app",
      "main",
      { limit: "5" },
      "`limit` is not a known field.",
    ],
  ] as [string, string, string, Record<string, string>, string][])(
    "refuses %s with invalid_input",
    async (_, project, branch, query, rule) => {
      expectInvalidInput(
        await read(project, branch, query),
        `The input is not valid. ${rule}`
      );
    }
  );

  it("takes a Branch of 253 characters with slashes", async () => {
    const branch = `release/${"a".repeat(241)}/q4x`;
    expect(branch).toHaveLength(253);
    cluster.add(
      codebaseObject({ name: "go-app" }),
      codebaseBranchObject({ name: "go-app-long", project: "go-app", branch })
    );

    const response = await read("go-app", encodeURIComponent(branch));

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({ name: branch });
  });

  it("gives 500 with the status phrase for a fault of the cluster", async () => {
    cluster.faultStatus = 503;

    const response = await read("go-app", "main");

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
