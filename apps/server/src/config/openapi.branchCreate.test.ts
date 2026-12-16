import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { k8sApiError } from "@my-project/trpc/__mocks__/k8sApiError.js";
import {
  codebaseBranchObject,
  codebaseObject,
  FakeResources,
} from "./__fixtures__/k8sResources.js";
import {
  createRestTestApp,
  expectInvalidInput,
  expectNoInternalText,
  logLineOf,
  PERMISSION_ADVICE,
  type RestErrorBody,
} from "./__fixtures__/restTestApp.js";

const k8s = vi.hoisted(() => ({
  KubeConfig: {},
  getResource: vi.fn(),
  listResource: vi.fn(),
  createResource: vi.fn(),
  checkSelfSubjectAccess: vi.fn(),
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
  cluster.add(
    codebaseObject({ name: "go-app" }),
    codebaseBranchObject({
      name: "go-app-main",
      project: "go-app",
      branch: "main",
    })
  );

  ({ app, logLines } = await createRestTestApp("warn"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await app.close();
});

function create(project: string, body: unknown) {
  return app.inject({
    method: "POST",
    url: `/rest/v1/projects/${project}/branches`,
    payload: body as Record<string, unknown>,
  });
}

function read(project: string, branch: string) {
  return app.inject({
    method: "GET",
    url: `/rest/v1/projects/${project}/branches/${encodeURIComponent(branch)}`,
  });
}

function createdBranches() {
  return cluster.objectsOf("CodebaseBranch") as unknown as {
    metadata: { name: string; labels: Record<string, string> };
    spec: Record<string, unknown>;
  }[];
}

function unreadCluster() {
  expect(k8s.getResource).not.toHaveBeenCalled();
  expect(k8s.listResource).not.toHaveBeenCalled();
  expect(k8s.createResource).not.toHaveBeenCalled();
}

describe("POST /rest/v1/projects/:project/branches", () => {
  it("answers 201 with the Branch object, not available, with no status yet", async () => {
    const response = await create("go-app", { name: "feature/login" });

    expect(response.statusCode, response.body).toBe(201);
    expect(response.json()).toEqual({
      name: "feature/login",
      project: "go-app",
      default: false,
      release: false,
      version: null,
      buildPipeline: null,
      reviewPipeline: null,
      securityPipeline: null,
      lastSuccessfulBuild: null,
      status: null,
      message: null,
      available: false,
      stale: false,
      portalUrl:
        "http://localhost:8000/c/main/projects/edp/go-app?tab=branches",
    });
  });

  it("gives the Branch to the read route, with the same object as the 201 answer", async () => {
    const created = await create("go-app", { name: "feature/login" });

    const response = await read("go-app", "feature/login");

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual(created.json());
  });

  it("gives `default` true for the Git branch name of the default Branch of a Project that has no Branch with it", async () => {
    cluster.add(codebaseObject({ name: "java-lib", defaultBranch: "master" }));

    const response = await create("java-lib", { name: "master" });

    expect(response.statusCode, response.body).toBe(201);
    expect(response.json()).toMatchObject({ name: "master", default: true });
  });

  it.each([
    ["no slash", "dev", "go-app-dev-"],
    ["one slash", "feature/login", "go-app-feature-login-"],
    ["two slashes", "release/2026/q4", "go-app-release-2026-q4-"],
    ["two slashes and dots", "release/0.4.3", "go-app-release-0-4-3-"],
  ])(
    "creates a Branch resource for a name with %s, as the Portal form does",
    async (_, name, resourcePrefix) => {
      const response = await create("go-app", { name });

      expect(response.statusCode, response.body).toBe(201);
      expect(response.json()).toMatchObject({ name, project: "go-app" });
      const resource = createdBranches().find(
        ({ spec }) => spec.branchName === name
      );
      expect(resource?.metadata.name).toMatch(
        new RegExp(`^${resourcePrefix.replaceAll(".", "\\.")}[a-z0-9]{5}$`)
      );
      expect(resource?.metadata.labels).toMatchObject({
        "app.edp.epam.com/codebase": "go-app",
      });
      expect(resource?.spec).toMatchObject({
        branchName: name,
        codebaseName: "go-app",
        release: false,
      });
    }
  );

  it("onboards a Git branch that no Branch of the Project has, with an empty fromCommit", async () => {
    // The Git server holds the Git branch `dev`. The operator reads an empty
    // `fromCommit` as no reference to check, and skips the Git create for a Git
    // branch that exists.
    const response = await create("go-app", { name: "dev" });

    expect(response.statusCode, response.body).toBe(201);
    expect(
      createdBranches().find(({ spec }) => spec.branchName === "dev")?.spec
    ).toMatchObject({ fromCommit: "" });
  });

  it("creates the Branch in the default namespace", async () => {
    await create("go-app", { name: "feature/login" });

    expect(k8s.createResource).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "CodebaseBranch" }),
      "edp",
      expect.anything()
    );
  });
});

describe("POST /rest/v1/projects/:project/branches: duplicate", () => {
  it("gives 409 branch_exists for the Git branch name of a Branch of the Project, and creates nothing", async () => {
    const response = await create("go-app", { name: "main" });

    expect(response.statusCode).toBe(409);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "CONFLICT",
      reason: "branch_exists",
      message:
        "The Project go-app has a Branch with the Git branch main. " +
        "A create needs a Git branch name that no Branch of the Project has.",
    });
    expect(k8s.createResource).not.toHaveBeenCalled();
    expect(createdBranches()).toHaveLength(1);
  });

  it("gives 409 branch_exists for a name with slashes", async () => {
    expect((await create("go-app", { name: "release/0.4.3" })).statusCode).toBe(
      201
    );

    const response = await create("go-app", { name: "release/0.4.3" });

    expect(response.statusCode).toBe(409);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      reason: "branch_exists",
      message: expect.stringContaining("the Git branch release/0.4.3."),
    });
    expect(createdBranches()).toHaveLength(2);
  });

  it("compares the Git branch name, not the name of the Branch resource", async () => {
    cluster.add(
      codebaseBranchObject({
        name: "go-app-feature",
        project: "go-app",
        branch: "feature/login",
      })
    );

    const response = await create("go-app", { name: "go-app-feature" });

    expect(response.statusCode, response.body).toBe(201);
  });

  it("compares the case of the Git branch name", async () => {
    const response = await create("go-app", { name: "Main" });

    expect(response.statusCode, response.body).toBe(201);
  });

  it("does not take a Git branch name of another Project, also with a label of this Project on a Branch of the other", async () => {
    cluster.add(
      codebaseObject({ name: "java-lib" }),
      codebaseBranchObject({
        name: "java-lib-hotfix",
        project: "java-lib",
        branch: "hotfix",
      }),
      codebaseBranchObject({
        name: "java-lib-misplaced",
        project: "java-lib",
        branch: "misplaced",
        labelProject: "go-app",
      })
    );

    for (const name of ["hotfix", "misplaced"]) {
      const response = await create("go-app", { name });

      expect(response.statusCode, response.body).toBe(201);
    }
  });

  it("gives 409 branch_exists to the second of two creates that run one after the other", async () => {
    const first = await create("go-app", { name: "feature/login" });
    const second = await create("go-app", { name: "feature/login" });

    expect([first.statusCode, second.statusCode]).toEqual([201, 409]);
    expect(
      createdBranches().filter(
        ({ spec }) => spec.branchName === "feature/login"
      )
    ).toHaveLength(1);
  });
});

describe("POST /rest/v1/projects/:project/branches: errors", () => {
  it("gives 404 project_not_found with the Project and the namespace", async () => {
    const response = await create("ghost", { name: "feature/login" });

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "NOT_FOUND",
      reason: "project_not_found",
      message: "The namespace edp has no Project ghost.",
    });
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("gives 404 project_not_found, not 400, for a name that is not valid in a Project that does not exist", async () => {
    const response = await create("ghost", { name: "feature//login" });

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error.reason).toBe(
      "project_not_found"
    );
  });

  it("gives 403 permission_denied for Branches before any read, to a Caller who cannot create Branches", async () => {
    cluster.createDenied.add("codebasebranches");

    for (const project of ["go-app", "ghost"]) {
      const response = await create(project, { name: "feature/login" });

      expect(response.statusCode).toBe(403);
      expect((response.json() as RestErrorBody).error).toEqual({
        code: "FORBIDDEN",
        reason: "permission_denied",
        message: `The Caller has no permission to create Branches in the namespace edp. ${PERMISSION_ADVICE}`,
      });
      expectNoInternalText(response.body);
    }
    unreadCluster();
  });

  it("gives 403 permission_denied before any read, also for a name that is not valid", async () => {
    cluster.createDenied.add("codebasebranches");

    const response = await create("go-app", { name: "feature//login" });

    expect(response.statusCode).toBe(403);
    unreadCluster();
  });

  it("gives 403 permission_denied for Branches when the create is refused and the access review cannot say", async () => {
    cluster.createDenied.add("codebasebranches");
    k8s.checkSelfSubjectAccess.mockResolvedValue(undefined);

    const response = await create("go-app", { name: "feature/login" });

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      reason: "permission_denied",
      message: `The Caller has no permission to create Branches in the namespace edp. ${PERMISSION_ADVICE}`,
    });
    expect(createdBranches()).toHaveLength(1);
  });

  it("gives 403 permission_denied for Projects to a Caller who can create Branches and cannot read Projects", async () => {
    cluster.forbiddenKinds.add("Codebase");

    const response = await create("go-app", { name: "feature/login" });

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      reason: "permission_denied",
      message: `The Caller has no permission to get Projects in the namespace edp. ${PERMISSION_ADVICE}`,
    });
  });

  it("gives 403 permission_denied for Branches to a Caller who can create Branches and cannot list them", async () => {
    cluster.forbiddenKinds.add("CodebaseBranch");

    const response = await create("go-app", { name: "feature/login" });

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      reason: "permission_denied",
      message: `The Caller has no permission to list Branches in the namespace edp. ${PERMISSION_ADVICE}`,
    });
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("gives 401 unauthenticated when Kubernetes refuses the token", async () => {
    cluster.faultStatus = 401;

    const response = await create("go-app", { name: "feature/login" });

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
    });
  });

  it("gives 401 unauthenticated to a request with no session and no token", async () => {
    await app.close();
    ({ app, logLines } = await createRestTestApp("warn", null));

    const response = await create("go-app", { name: "feature/login" });

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
    });
    unreadCluster();
  });

  it("gives 500 with the status phrase, and the Kubernetes error in the log, for a fault of the cluster on the create", async () => {
    k8s.createResource.mockRejectedValue(
      k8sApiError(500, "fault of the apiserver")
    );

    const response = await create("go-app", { name: "feature/login" });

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

  it("refuses a create when the Portal has no default namespace", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "");

    expectInvalidInput(
      await create("go-app", { name: "feature/login" }),
      "The input is not valid. `namespace` is required: the Portal has no default namespace."
    );
    unreadCluster();
  });
});

describe("POST /rest/v1/projects/:project/branches: name", () => {
  it("refuses an empty name with invalid_input, and never gives the name of the builder", async () => {
    expectInvalidInput(
      await create("go-app", { name: "" }),
      "The input is not valid. `name` must have 1 or more characters."
    );
    expect(k8s.createResource).not.toHaveBeenCalled();
    expect(createdBranches()).toHaveLength(1);
  });

  it("refuses a request with no name with invalid_input", async () => {
    expectInvalidInput(
      await create("go-app", {}),
      "The input is not valid. `name` is required."
    );
  });

  it("refuses a request with no body with invalid_input", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/rest/v1/projects/go-app/branches",
    });

    expect(response.statusCode).toBe(400);
    expect((response.json() as RestErrorBody).error.reason).toBe(
      "invalid_input"
    );
  });

  it.each([
    ["/feature", "cannot start with a slash, a dot or a dash"],
    ["-feature", "cannot start with a slash, a dot or a dash"],
    ["feature/", "cannot end with a slash, a dot or a dash"],
    ["feature.", "cannot end with a slash, a dot or a dash"],
    [
      "feature//login",
      "cannot have two characters of slash, dot or dash in a row",
    ],
    [
      "feature/-login",
      "cannot have two characters of slash, dot or dash in a row",
    ],
    ["feature login", "has a character that is not supported"],
    ["feature~1", "has a character that is not supported"],
    ["feature@{1}", "has a character that is not supported"],
  ])(
    "refuses the name %j with invalid_input that gives the rule",
    async (name, rule) => {
      const response = await create("go-app", { name });

      expectInvalidInput(response, `The input is not valid. \`name\` ${rule}.`);
      expect(k8s.createResource).not.toHaveBeenCalled();
      expect(createdBranches()).toHaveLength(1);
      expect(logLineOf(logLines, response, "Branch name")).toBeDefined();
    }
  );

  it("takes a name of 253 characters and refuses one of 254", async () => {
    const longest = `release/${"a".repeat(241)}/q4x`;
    expect(longest).toHaveLength(253);

    expect((await create("go-app", { name: longest })).statusCode).toBe(201);
    expectInvalidInput(
      await create("go-app", { name: `${longest}x` }),
      "The input is not valid. `name` must have 253 or fewer characters."
    );
  });

  it.each([
    ["a name that is not text", { name: 7 }, "`name` must be a string."],
    [
      "a field that the route does not take",
      { name: "feature/login", release: true },
      "`release` is not a known field.",
    ],
  ])("refuses %s with invalid_input", async (_, body, rule) => {
    expectInvalidInput(
      await create("go-app", body),
      `The input is not valid. ${rule}`
    );
    expect(createdBranches()).toHaveLength(1);
  });

  it.each([
    ["Go_App", "`project` has a format that is not valid."],
    ["a".repeat(254), "`project` must have 253 or fewer characters."],
  ])("refuses the Project %s with invalid_input", async (project, rule) => {
    expectInvalidInput(
      await create(project, { name: "feature/login" }),
      `The input is not valid. ${rule}`
    );
  });
});
