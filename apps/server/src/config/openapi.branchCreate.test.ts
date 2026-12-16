import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { k8sApiError } from "@my-project/trpc/__mocks__/k8sApiError.js";
import {
  codebaseBranchObject,
  codebaseObject,
  FakeResources,
  gitServerObject,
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
    gitServerObject({ name: "gitlab" }),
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
      buildPipeline: "gitlab-go-gin-app-build-default",
      reviewPipeline: "gitlab-go-gin-app-review",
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

  it("onboards a Git branch that no Branch of the Project has, with the Git branch name of the Default Branch as fromCommit", async () => {
    // The Git server holds the Git branch `dev`. The operator resolves the
    // set `fromCommit` (the Git branch `main` exists) and skips the Git create
    // for a Git branch that exists, so the onboard is a 201 and not a failure.
    const response = await create("go-app", { name: "dev" });

    expect(response.statusCode, response.body).toBe(201);
    expect(
      createdBranches().find(({ spec }) => spec.branchName === "dev")?.spec
    ).toMatchObject({ fromCommit: "main" });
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

  describe("a Branch with the Git branch name appears after the list of the create", () => {
    function competeWith(branch: string) {
      const create = k8s.createResource.getMockImplementation()!;
      k8s.createResource.mockImplementationOnce(async (...args: unknown[]) => {
        cluster.add(
          codebaseBranchObject({
            name: `go-app-${branch.replaceAll("/", "-")}-other`,
            project: "go-app",
            branch,
          })
        );
        return create(...args);
      });
    }

    it("gives 409 branch_exists when the webhook of the operator refuses the create", async () => {
      competeWith("feature/login");

      const response = await create("go-app", { name: "feature/login" });

      expect(response.statusCode, response.body).toBe(409);
      expect((response.json() as RestErrorBody).error).toEqual({
        code: "CONFLICT",
        reason: "branch_exists",
        message:
          "The Project go-app has a Branch with the Git branch feature/login. " +
          "A create needs a Git branch name that no Branch of the Project has.",
      });
      expectNoInternalText(response.body);
      expect(createdBranches()).toHaveLength(2);
    });

    it("keeps 403 permission_denied when the Branch that appeared has another Git branch name", async () => {
      k8s.createResource.mockImplementationOnce(async () => {
        cluster.add(
          codebaseBranchObject({
            name: "go-app-other",
            project: "go-app",
            branch: "other",
          })
        );
        throw k8sApiError(403, "forbidden");
      });

      const response = await create("go-app", { name: "feature/login" });

      expect(response.statusCode).toBe(403);
      expect((response.json() as RestErrorBody).error).toMatchObject({
        reason: "permission_denied",
        message: `The Caller has no permission to create Branches in the namespace edp. ${PERMISSION_ADVICE}`,
      });
    });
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

type CreatedBranch = ReturnType<typeof createdBranches>[number];

function createdSpec(branch: string, project = "go-app") {
  return createdBranches().find(
    ({ spec }) => spec.branchName === branch && spec.codebaseName === project
  )?.spec;
}

function gitServerReads() {
  return k8s.getResource.mock.calls.filter(
    (call) => (call[0] as { kind: string }).kind === "GitServer"
  );
}

function replaceDefaultBranch(pipelines: Record<string, string> | null) {
  cluster.remove("CodebaseBranch", "go-app-main");
  cluster.add(
    codebaseBranchObject({
      name: "go-app-main",
      project: "go-app",
      branch: "main",
      pipelines,
    })
  );
}

const DEFAULT_BRANCH_PIPELINES = {
  build: "gitlab-go-gin-app-build-default",
  review: "gitlab-go-gin-app-review",
};

describe("POST /rest/v1/projects/:project/branches: defaults", () => {
  it("takes the start source and the pipelines from the Default Branch, and no version, for the name only", async () => {
    const response = await create("go-app", { name: "feature/login" });

    expect(response.statusCode, response.body).toBe(201);
    expect(createdSpec("feature/login")).toEqual({
      branchName: "feature/login",
      codebaseName: "go-app",
      fromCommit: "main",
      release: false,
      pipelines: DEFAULT_BRANCH_PIPELINES,
    });
  });

  it("takes the Git branch name of the Default Branch from the Project, also when no Branch has it", async () => {
    cluster.add(codebaseObject({ name: "java-lib", defaultBranch: "master" }));

    await create("java-lib", { name: "feature/login" });

    expect(createdSpec("feature/login", "java-lib")).toMatchObject({
      fromCommit: "master",
    });
  });

  it("takes the Security pipeline of the Default Branch", async () => {
    replaceDefaultBranch({
      ...DEFAULT_BRANCH_PIPELINES,
      security: "custom-security",
    });

    const response = await create("go-app", { name: "feature/login" });

    expect(response.json()).toMatchObject({
      securityPipeline: "custom-security",
    });
  });

  it("takes the pipelines of the Default Branch, not those of another Branch", async () => {
    cluster.add(
      codebaseBranchObject({
        name: "go-app-other",
        project: "go-app",
        branch: "other",
        pipelines: { build: "other-build", review: "other-review" },
      })
    );

    await create("go-app", { name: "feature/login" });

    expect(createdSpec("feature/login")?.pipelines).toEqual(
      DEFAULT_BRANCH_PIPELINES
    );
  });

  it("reads no Git server and sets no Security pipeline when the Default Branch has the Build and Review pipelines only", async () => {
    cluster.forbiddenKinds.add("GitServer");

    const response = await create("go-app", { name: "feature/login" });

    expect(response.statusCode, response.body).toBe(201);
    expect(gitServerReads()).toHaveLength(0);
    expect(createdSpec("feature/login")?.pipelines).toEqual(
      DEFAULT_BRANCH_PIPELINES
    );
    expect(response.json()).toMatchObject({ securityPipeline: null });
  });

  it("derives the Build and Review pipelines from the Git server and the Project when the Default Branch has none, and sets no Security pipeline", async () => {
    replaceDefaultBranch(null);

    const response = await create("go-app", { name: "feature/login" });

    expect(response.statusCode, response.body).toBe(201);
    expect(createdSpec("feature/login")?.pipelines).toEqual(
      DEFAULT_BRANCH_PIPELINES
    );
    expect(response.json()).toMatchObject({
      buildPipeline: DEFAULT_BRANCH_PIPELINES.build,
      reviewPipeline: DEFAULT_BRANCH_PIPELINES.review,
      securityPipeline: null,
    });
  });

  it("derives only the Build and Review pipelines the Default Branch has not", async () => {
    replaceDefaultBranch({ build: "custom-build" });

    await create("go-app", { name: "feature/login" });

    expect(createdSpec("feature/login")?.pipelines).toEqual({
      ...DEFAULT_BRANCH_PIPELINES,
      build: "custom-build",
    });
  });

  it("derives the pipelines for a Project that has no Branch", async () => {
    cluster.add(codebaseObject({ name: "java-lib", defaultBranch: "master" }));

    const response = await create("java-lib", { name: "feature/login" });

    expect(response.statusCode, response.body).toBe(201);
    expect(createdSpec("feature/login", "java-lib")?.pipelines).toEqual(
      DEFAULT_BRANCH_PIPELINES
    );
  });

  it.each(["edp", "semver"])(
    "copies the version of the Default Branch for a Project with the versioning type %s",
    async (versioningType) => {
      cluster.add(
        codebaseObject({ name: "ver-app", versioningType }),
        codebaseBranchObject({
          name: "ver-app-main",
          project: "ver-app",
          branch: "main",
          version: "1.2.0-SNAPSHOT",
        })
      );

      const response = await create("ver-app", { name: "feature/login" });

      expect(response.statusCode, response.body).toBe(201);
      expect(createdSpec("feature/login", "ver-app")).toMatchObject({
        version: "1.2.0-SNAPSHOT",
      });
      expect(response.json()).toMatchObject({ version: "1.2.0-SNAPSHOT" });
    }
  );

  it("sets no version for a Project with the versioning type default", async () => {
    cluster.add(
      codebaseObject({ name: "ver-app", versioningType: "default" }),
      codebaseBranchObject({
        name: "ver-app-main",
        project: "ver-app",
        branch: "main",
        version: "1.2.0-SNAPSHOT",
      })
    );

    const response = await create("ver-app", { name: "feature/login" });

    expect(createdSpec("feature/login", "ver-app")?.version).toBeUndefined();
    expect(response.json()).toMatchObject({ version: null });
  });

  it("sets no version for a KRCI versioning Project whose Default Branch has no version", async () => {
    cluster.add(
      codebaseObject({ name: "ver-app", versioningType: "edp" }),
      codebaseBranchObject({
        name: "ver-app-main",
        project: "ver-app",
        branch: "main",
      })
    );

    await create("ver-app", { name: "feature/login" });

    expect(createdSpec("feature/login", "ver-app")?.version).toBeUndefined();
  });
});

describe("POST /rest/v1/projects/:project/branches: inputs", () => {
  it.each([
    ["a commit hash", "0123456789abcdef0123456789abcdef01234567"],
    ["a Git branch name", "release/0.4.3"],
    ["a reference that the Git server does not have", "no/such/reference"],
  ])(
    "sends %s in fromCommit to the operator unchanged",
    async (_, fromCommit) => {
      const response = await create("go-app", {
        name: "feature/login",
        fromCommit,
      });

      expect(response.statusCode, response.body).toBe(201);
      expect(createdSpec("feature/login")).toMatchObject({ fromCommit });
    }
  );

  it("takes the Build pipeline and the Review pipeline of the request, and the Security pipeline from the Default Branch", async () => {
    replaceDefaultBranch({
      ...DEFAULT_BRANCH_PIPELINES,
      security: "custom-security",
    });

    const response = await create("go-app", {
      name: "feature/login",
      buildPipeline: "my-build",
      reviewPipeline: "my-review",
    });

    expect(response.statusCode, response.body).toBe(201);
    expect(createdSpec("feature/login")).toMatchObject({
      pipelines: {
        build: "my-build",
        review: "my-review",
        security: "custom-security",
      },
    });
  });

  it("does not check that a named Pipeline exists", async () => {
    const response = await create("go-app", {
      name: "feature/login",
      buildPipeline: "no-such-pipeline",
    });

    expect(response.statusCode, response.body).toBe(201);
    expect(response.json()).toMatchObject({
      buildPipeline: "no-such-pipeline",
    });
  });

  it("creates the Branch in the namespace of the request", async () => {
    cluster.add(
      gitServerObject({ name: "gitlab", namespace: "team-b" }),
      codebaseObject({ name: "go-app", namespace: "team-b" })
    );

    const response = await create("go-app", {
      name: "feature/login",
      namespace: "team-b",
      fromCommit: "0123456789abcdef0123456789abcdef01234567",
      buildPipeline: "my-build",
      reviewPipeline: "my-review",
    });

    expect(response.statusCode, response.body).toBe(201);
    expect(k8s.createResource).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "CodebaseBranch" }),
      "team-b",
      expect.objectContaining({
        spec: expect.objectContaining({
          branchName: "feature/login",
          fromCommit: "0123456789abcdef0123456789abcdef01234567",
          pipelines: { build: "my-build", review: "my-review" },
        }),
      })
    );
    expect(response.json()).toMatchObject({
      portalUrl:
        "http://localhost:8000/c/main/projects/team-b/go-app?tab=branches",
    });
  });

  it("gives 404 project_not_found for a namespace that has not the Project", async () => {
    const response = await create("go-app", {
      name: "feature/login",
      namespace: "team-b",
    });

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      reason: "project_not_found",
      message: "The namespace team-b has no Project go-app.",
    });
  });

  it("checks the right to create Branches in the namespace of the request, before any read", async () => {
    cluster.createDenied.add("codebasebranches");

    const response = await create("go-app", {
      name: "feature/login",
      namespace: "team-b",
    });

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error.message).toContain(
      "in the namespace team-b."
    );
    unreadCluster();
  });

  it.each([
    [
      "an empty fromCommit",
      { fromCommit: "" },
      "`fromCommit` must have 1 or more characters.",
    ],
    [
      "a Build pipeline that is not a name",
      { buildPipeline: "Build Pipe" },
      "`buildPipeline` has a format that is not valid.",
    ],
    [
      "an empty Review pipeline",
      { reviewPipeline: "" },
      "`reviewPipeline` must have 1 or more characters.",
    ],
    [
      "a namespace that is not a name",
      { namespace: "Team_B" },
      "`namespace` has a format that is not valid.",
    ],
    [
      "a Security pipeline",
      { securityPipeline: "sec" },
      "`securityPipeline` is not a known field.",
    ],
  ])("refuses %s with invalid_input", async (_, extra, rule) => {
    expectInvalidInput(
      await create("go-app", { name: "feature/login", ...extra }),
      `The input is not valid. ${rule}`
    );
    expect(createdBranches()).toHaveLength(1);
  });
});

describe("POST /rest/v1/projects/:project/branches: no resolvable pipeline", () => {
  beforeEach(() => {
    replaceDefaultBranch(null);
    cluster.remove("GitServer", "gitlab");
  });

  it("gives one 400 invalid_input that names buildPipeline and reviewPipeline, and creates nothing", async () => {
    const response = await create("go-app", { name: "feature/login" });

    expectInvalidInput(
      response,
      "The input is not valid. " +
        "`buildPipeline` is required: the Default Branch has none and the Git server of the Project does not exist. " +
        "`reviewPipeline` is required: the Default Branch has none and the Git server of the Project does not exist."
    );
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("gives 400 invalid_input that names buildPipeline when the request has the Review pipeline", async () => {
    const response = await create("go-app", {
      name: "feature/login",
      reviewPipeline: "my-review",
    });

    expectInvalidInput(
      response,
      "The input is not valid. `buildPipeline` is required: the Default Branch has none and the Git server of the Project does not exist."
    );
  });

  it("gives 400 invalid_input that names reviewPipeline when the request has the Build pipeline", async () => {
    const response = await create("go-app", {
      name: "feature/login",
      buildPipeline: "my-build",
    });

    expectInvalidInput(
      response,
      "The input is not valid. `reviewPipeline` is required: the Default Branch has none and the Git server of the Project does not exist."
    );
  });

  it("creates the Branch with no Security pipeline when the request has both pipelines", async () => {
    const response = await create("go-app", {
      name: "feature/login",
      buildPipeline: "my-build",
      reviewPipeline: "my-review",
    });

    expect(response.statusCode, response.body).toBe(201);
    expect(createdSpec("feature/login")).toMatchObject({
      pipelines: { build: "my-build", review: "my-review" },
    });
    expect(response.json()).toMatchObject({ securityPipeline: null });
  });

  it("gives 400 invalid_input for a Project whose Git server is not a Kubernetes name, with no read of it", async () => {
    cluster.add(codebaseObject({ name: "odd-app", gitServer: "Git_Server" }));

    const response = await create("odd-app", { name: "feature/login" });

    expectInvalidInput(
      response,
      "The input is not valid. " +
        "`buildPipeline` is required: the Default Branch has none and the Git server of the Project does not exist. " +
        "`reviewPipeline` is required: the Default Branch has none and the Git server of the Project does not exist."
    );
    expect(gitServerReads()).toHaveLength(0);
  });

  it("gives 403 permission_denied for GitServers to a Caller who cannot read them", async () => {
    cluster.add(gitServerObject({ name: "gitlab" }));
    cluster.forbiddenKinds.add("GitServer");

    const response = await create("go-app", { name: "feature/login" });

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      reason: "permission_denied",
      message: `The Caller has no permission to get GitServers in the namespace edp. ${PERMISSION_ADVICE}`,
    });
    expect(k8s.createResource).not.toHaveBeenCalled();
  });
});

describe("POST /rest/v1/projects/:project/branches: start source that the operator refuses", () => {
  it("answers 201, and shows the failure of the operator in status and message after a read", async () => {
    const response = await create("go-app", {
      name: "feature/login",
      fromCommit: "no-such-reference",
    });
    expect(response.statusCode, response.body).toBe(201);
    expect(response.json()).toMatchObject({
      status: null,
      message: null,
      available: false,
    });

    const [resource] = (
      cluster.objectsOf("CodebaseBranch") as unknown as CreatedBranch[]
    ).filter(({ spec }) => spec.branchName === "feature/login");
    cluster.remove("CodebaseBranch", resource.metadata.name);
    cluster.add({
      ...(resource as unknown as Record<string, unknown>),
      status: {
        action: "check_commit_hash_exists",
        detailedMessage:
          "reference no-such-reference doesn't exist: reference not found",
        failureCount: 1,
        lastTimeUpdated: "2026-12-10T09:15:39Z",
        result: "error",
        status: "failed",
        username: "system",
        value: "failed",
      },
    } as never);

    const afterOperator = await read("go-app", "feature/login");

    expect(afterOperator.statusCode, afterOperator.body).toBe(200);
    expect(afterOperator.json()).toMatchObject({
      status: "failed",
      message: "reference no-such-reference doesn't exist: reference not found",
      available: false,
    });
  });
});

describe("POST /rest/v1/projects/:project/branches: spec of the browser", () => {
  // Same fixture values and expected spec as `branchCreateParity.test.ts` of the client.
  it("has the spec and the labels of the browser for a Default Branch with pipelines and a version, KRCI versioning", async () => {
    cluster.add(
      codebaseObject({ name: "ver-app", versioningType: "edp" }),
      codebaseBranchObject({
        name: "ver-app-main",
        project: "ver-app",
        branch: "main",
        pipelines: {
          build: "custom-build",
          review: "custom-review",
          security: "custom-security",
        },
        version: "1.2.0-SNAPSHOT",
      })
    );

    const response = await create("ver-app", { name: "feature/login" });

    expect(response.statusCode, response.body).toBe(201);
    const resource = createdBranches().find(
      ({ spec }) => spec.branchName === "feature/login"
    );
    expect(resource?.spec).toEqual({
      branchName: "feature/login",
      codebaseName: "ver-app",
      fromCommit: "main",
      release: false,
      version: "1.2.0-SNAPSHOT",
      pipelines: {
        build: "custom-build",
        review: "custom-review",
        security: "custom-security",
      },
    });
    expect(resource?.metadata.labels).toEqual({
      "app.edp.epam.com/codebase": "ver-app",
    });
  });

  it("has the spec and the labels of the browser for a Default Branch with Build and Review pipelines and no Security pipeline", async () => {
    cluster.add(
      codebaseObject({ name: "ver-app", versioningType: "default" }),
      codebaseBranchObject({
        name: "ver-app-main",
        project: "ver-app",
        branch: "main",
        pipelines: { build: "custom-build", review: "custom-review" },
      })
    );

    const response = await create("ver-app", { name: "feature/login" });

    expect(response.statusCode, response.body).toBe(201);
    const resource = createdBranches().find(
      ({ spec }) => spec.branchName === "feature/login"
    );
    expect(resource?.spec).toEqual({
      branchName: "feature/login",
      codebaseName: "ver-app",
      fromCommit: "main",
      release: false,
      pipelines: { build: "custom-build", review: "custom-review" },
    });
    expect(resource?.metadata.labels).toEqual({
      "app.edp.epam.com/codebase": "ver-app",
    });
  });

  it("has the spec and the labels of the browser for a Default Branch with no pipelines, derived from the Git server", async () => {
    replaceDefaultBranch(null);

    const response = await create("go-app", { name: "feature/login" });

    expect(response.statusCode, response.body).toBe(201);
    const resource = createdBranches().find(
      ({ spec }) => spec.branchName === "feature/login"
    );
    expect(resource?.spec).toEqual({
      branchName: "feature/login",
      codebaseName: "go-app",
      fromCommit: "main",
      release: false,
      pipelines: {
        build: "gitlab-go-gin-app-build-default",
        review: "gitlab-go-gin-app-review",
      },
    });
    expect(resource?.metadata.labels).toEqual({
      "app.edp.epam.com/codebase": "go-app",
    });
  });
});
