import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { createMockPipelineRun, pipelineType } from "@my-project/shared";
import { k8sApiError } from "@my-project/trpc/__mocks__/k8sApiError.js";
import { mockSession } from "@my-project/trpc/__mocks__/session.js";
import { makeJwt } from "@my-project/trpc/__mocks__/token.js";
import {
  codebaseBranchObject,
  staleCondition,
} from "./__fixtures__/k8sResources.js";
import {
  gitServerOf,
  gitTriggerTemplate,
  HTTPS_GIT_SERVER,
  SSH_GIT_SERVER,
} from "./__fixtures__/gitSource.js";
import { matchesSelector } from "./__fixtures__/labelSelector.js";
import {
  createdFromDraft,
  GENERATED_SUFFIX,
} from "./__fixtures__/pipelineRunStores.js";
import { createRegisterOpenApiOptions } from "./__fixtures__/registerOpenApiOptions.js";
import { createRestTestApp } from "./__fixtures__/restTestApp.js";
import { ROUTER_OPTIONS } from "./routerOptions.js";

const k8s = vi.hoisted(() => ({
  KubeConfig: {},
  getResource: vi.fn(),
  listResource: vi.fn(),
  createResource: vi.fn(),
  getSelfSubjectReview: vi.fn(),
  checkSelfSubjectAccess: vi.fn(),
}));

vi.mock("@my-project/trpc/clients/k8s/index.js", () => ({
  K8sClient: Object.assign(
    vi.fn(function () {
      return k8s;
    }),
    { fromToken: vi.fn(() => k8s) }
  ),
}));

import { registerOpenApi } from "./openapi.js";

const RENEW =
  "Give the client a new token and call again. The Portal gives a user token with Copy Token. " +
  "A call with the same token fails.";

const BUILD = { namespace: "edp", project: "my-app", branch: "main" };

interface ErrorBody {
  error: { code: string; reason?: string; message: string };
}

let app: FastifyInstance;
/** Cookie session of the next request; `undefined` sends a request with no session. */
let sessionUser: unknown;

beforeEach(async () => {
  vi.clearAllMocks();
  for (const fake of Object.values(k8s)) {
    if (vi.isMockFunction(fake)) fake.mockReset();
  }
  sessionUser = undefined;
  app = Fastify({ logger: false, routerOptions: ROUTER_OPTIONS });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  app.decorateRequest("session", null as any);
  app.addHook("onRequest", async (req) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (req as any).session = { user: structuredClone(sessionUser) };
  });
  registerOpenApi(app, createRegisterOpenApiOptions());
  await app.ready();
});

afterEach(async () => {
  await app.close();
});

/** The Portal checks a token with a cluster issuer by a SelfSubjectReview. */
function serviceAccountToken(expiresInSeconds: number): string {
  return makeJwt({
    iss: "https://kubernetes.default.svc",
    sub: "system:serviceaccount:edp:ci",
    exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
  });
}

const RESOURCES: Record<string, unknown> = {
  Codebase: {
    metadata: { name: "my-app", namespace: "edp" },
    spec: { ciTool: "tekton", defaultBranch: "main", gitServer: "github" },
  },
  GitServer: {
    metadata: { name: "github", namespace: "edp" },
    spec: { gitHost: "github.com", gitProvider: "github" },
  },
  TriggerTemplate: {
    metadata: { name: "github-build-template", namespace: "edp" },
    spec: {
      resourcetemplates: [
        {
          apiVersion: "tekton.dev/v1",
          kind: "PipelineRun",
          metadata: { labels: {} },
          spec: { pipelineRef: { name: "build" }, params: [] },
        },
      ],
    },
  },
};

const BRANCH = {
  metadata: {
    name: "my-app-main-a1b2c",
    namespace: "edp",
    labels: { "app.edp.epam.com/codebase": "my-app" },
  },
  spec: {
    branchName: "main",
    codebaseName: "my-app",
    pipelines: { build: "build" },
  },
  status: { status: "created" },
};

/** A Git branch name with a slash: the Branch resource has another name. */
const FEATURE_BRANCH = {
  ...BRANCH,
  metadata: { ...BRANCH.metadata, name: "my-app-feature-login" },
  spec: { ...BRANCH.spec, branchName: "feature/login" },
};

/** A Git branch name of 40 hexadecimal characters: the form of a full commit SHA. */
const HEX_BRANCH = {
  ...BRANCH,
  metadata: { ...BRANCH.metadata, name: "my-app-hex" },
  spec: {
    ...BRANCH.spec,
    branchName: "4f1c2e9d0b7a3c5e8f6a1b2c3d4e5f60718293a4",
  },
};

const STALE_BRANCH = codebaseBranchObject({
  name: "my-app-gone",
  project: "my-app",
  branch: "gone",
  pipelines: { build: "build" },
  staleMark: { label: true, condition: staleCondition(true) },
});

const FOREIGN_BRANCH = codebaseBranchObject({
  name: "other-app-hotfix",
  project: "other-app",
  branch: "hotfix",
  labelProject: "my-app",
});

function primeCluster(pipelineRuns: unknown[] = []) {
  k8s.checkSelfSubjectAccess.mockResolvedValue(true);
  k8s.getResource.mockImplementation(
    async (config: { kind: string }, name: string) => {
      const resource = RESOURCES[config.kind] as
        { metadata: { name: string } } | undefined;
      if (resource?.metadata.name !== name) throw k8sApiError(404);
      return resource;
    }
  );
  k8s.listResource.mockImplementation(
    async (config: { kind: string }, _namespace: string, selector?: string) => {
      const items = (
        config.kind === "CodebaseBranch"
          ? [BRANCH, FEATURE_BRANCH, HEX_BRANCH, STALE_BRANCH, FOREIGN_BRANCH]
          : pipelineRuns
      ) as { metadata: { labels?: Record<string, string> } }[];
      return {
        items: items.filter((item) =>
          matchesSelector(item.metadata.labels, selector)
        ),
        metadata: {},
      };
    }
  );
  k8s.createResource.mockImplementation(
    async (_config: unknown, _namespace: string, draft: never) =>
      createdFromDraft(draft)
  );
}

function buildRequest(input: Record<string, unknown>) {
  const { project = "my-app", branch = "main", ...payload } = input;
  return {
    url: `/rest/v1/projects/${encodeURIComponent(String(project))}/branches/${encodeURIComponent(String(branch))}/builds`,
    payload,
  };
}

function build(
  headers: Record<string, string> = {},
  input: Record<string, unknown> = BUILD
) {
  return app.inject({ method: "POST", headers, ...buildRequest(input) });
}

describe("POST /rest/v1/projects/{project}/branches/{branch}/builds: token faults", () => {
  it("a request with no token gives 401 unauthenticated with the no-token sentence", async () => {
    const res = await build();

    expect(res.statusCode).toBe(401);
    expect(res.json<ErrorBody>().error).toEqual({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
      message: `The request has no token. ${RENEW}`,
    });
  });

  it("an expired Portal session with no refresh token gives 401 with the expired sentence", async () => {
    sessionUser = {
      ...mockSession.user,
      secret: { idToken: "id", idTokenExpiresAt: Date.now() - 1000 },
    };

    const res = await build();

    expect(res.statusCode).toBe(401);
    expect(res.json<ErrorBody>().error).toEqual({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
      message: `The token is expired. ${RENEW}`,
    });
  });

  it.each([
    ["an expired token", -3600, "The token is expired."],
    ["a token that is not valid", 3600, "The token is not valid."],
  ])(
    "%s gives 401 unauthenticated with its own first sentence",
    async (_, expiresIn, sentence) => {
      k8s.getSelfSubjectReview.mockRejectedValue(k8sApiError(401));

      const res = await build({
        authorization: `Bearer ${serviceAccountToken(expiresIn)}`,
      });

      expect(res.statusCode).toBe(401);
      expect(res.json<ErrorBody>().error).toEqual({
        code: "UNAUTHORIZED",
        reason: "unauthenticated",
        message: `${sentence} ${RENEW}`,
      });
    }
  );
});

describe("POST /rest/v1/projects/{project}/branches/{branch}/builds: Kubernetes faults", () => {
  beforeEach(() => {
    sessionUser = mockSession.user;
  });

  it("a Kubernetes 401 gives a REST 401 unauthenticated, not a 403", async () => {
    for (const call of [
      k8s.checkSelfSubjectAccess,
      k8s.getResource,
      k8s.listResource,
      k8s.createResource,
    ]) {
      call.mockRejectedValue(k8sApiError(401));
    }

    const res = await build();

    expect(res.statusCode).toBe(401);
    expect(res.json<ErrorBody>().error).toEqual({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
      message: `The token is not valid. ${RENEW}`,
    });
  });
});

describe("POST /rest/v1/projects/{project}/branches/{branch}/builds: permission faults", () => {
  beforeEach(() => {
    sessionUser = mockSession.user;
    primeCluster();
  });

  it("a Caller who cannot create PipelineRuns gets 403 permission_denied with the verb and the namespace", async () => {
    k8s.checkSelfSubjectAccess.mockResolvedValue(false);

    const res = await build();

    expect(res.statusCode).toBe(403);
    expect(res.json<ErrorBody>().error).toEqual({
      code: "FORBIDDEN",
      reason: "permission_denied",
      message:
        "The Caller has no permission to create PipelineRuns in the namespace edp. " +
        "A platform administrator gives this permission. A call with the same token fails.",
    });
    expect(k8s.checkSelfSubjectAccess).toHaveBeenCalledWith({
      verb: "create",
      group: "tekton.dev",
      version: "v1",
      resource: "pipelineruns",
      namespace: "edp",
    });
  });

  it("a Kubernetes 403 on the create after an allowed review stays a plain 403", async () => {
    k8s.createResource.mockRejectedValue(k8sApiError(403));

    const res = await build();

    expect(res.statusCode).toBe(403);
    expect(res.json<ErrorBody>().error).toEqual({
      code: "FORBIDDEN",
      message: "Forbidden",
    });
  });

  it.each([
    ["answers 403", () => Promise.reject(k8sApiError(403))],
    ["answers 404", () => Promise.reject(k8sApiError(404))],
    ["answers 429", () => Promise.reject(k8sApiError(429))],
    ["answers 503", () => Promise.reject(k8sApiError(503))],
    ["has no answer", () => Promise.resolve(undefined)],
  ])("an access review that %s does not stop the build", async (_, review) => {
    k8s.checkSelfSubjectAccess.mockImplementation(review);
    k8s.createResource.mockResolvedValue(
      createMockPipelineRun({
        name: "build-my-app-main-a1b2c",
        namespace: "edp",
        pipelineType: pipelineType.build,
        status: "running",
      })
    );

    const res = await build();

    expect(res.statusCode).toBe(201);
    expect(k8s.createResource).toHaveBeenCalledOnce();
  });

  it("a Kubernetes 403 on the PipelineRun list names the verb list", async () => {
    k8s.listResource.mockImplementation(async (config: { kind: string }) => {
      if (config.kind === "PipelineRun") throw k8sApiError(403);
      return { items: [BRANCH], metadata: {} };
    });

    const res = await build();

    expect(res.statusCode).toBe(403);
    expect(res.json<ErrorBody>().error.message).toMatch(
      /^The Caller has no permission to list PipelineRuns in the namespace edp\. /
    );
  });
});

describe("POST /rest/v1/projects/{project}/branches/{branch}/builds: input faults", () => {
  beforeEach(() => {
    sessionUser = mockSession.user;
    primeCluster();
  });

  it.each([
    [
      "a wrong Project",
      "project_not_found",
      { project: "ghost" },
      "The namespace edp has no Project ghost.",
    ],
    [
      "a wrong Branch",
      "branch_not_found",
      { branch: "ghost" },
      "The Project my-app has no Branch ghost.",
    ],
  ])(
    "%s gives 404 with %s and a message in Project words",
    async (_, reason, change, message) => {
      const res = await build({}, { ...BUILD, ...change });

      expect(res.statusCode).toBe(404);
      expect(res.json<ErrorBody>().error).toEqual({
        code: "NOT_FOUND",
        reason,
        message,
      });
      expect(message.toLowerCase()).not.toContain("codebase");
    }
  );

  it("a build while a build is in progress gives 409 build_in_progress with that PipelineRun", async () => {
    primeCluster([
      createMockPipelineRun({
        name: "build-my-app-main-x9k2p",
        namespace: "edp",
        codebase: "my-app",
        branch: BRANCH.metadata.name,
        pipelineType: pipelineType.build,
        status: "running",
      }),
    ]);

    const res = await build({}, { namespace: "edp", project: "my-app" });

    expect(res.statusCode).toBe(409);
    expect(res.json<ErrorBody>().error).toEqual({
      code: "CONFLICT",
      reason: "build_in_progress",
      message:
        "A build of this Branch is in progress: the PipelineRun build-my-app-main-x9k2p in the namespace edp. " +
        "Start a new build after this PipelineRun ends.",
    });
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("a build of a stale Branch gives 409 branch_stale", async () => {
    primeCluster();

    const res = await build(
      {},
      { namespace: "edp", project: "my-app", branch: "gone" }
    );

    expect(res.statusCode).toBe(409);
    expect(res.json<ErrorBody>().error).toEqual({
      code: "CONFLICT",
      reason: "branch_stale",
      message:
        "The codebase operator did not find the Git branch gone in the Git repository of the Project my-app at its last check. " +
        "After a push of the Git branch, a build can start at the next check. A restart of the codebase operator starts a check.",
    });
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  const runOfBranch = (
    name: string,
    status: Parameters<typeof createMockPipelineRun>[0]["status"]
  ) =>
    createMockPipelineRun({
      name,
      namespace: "edp",
      codebase: "my-app",
      branch: BRANCH.metadata.name,
      pipelineType: pipelineType.build,
      status,
    });

  it.each([
    [
      "Pending, with no status yet",
      {
        ...runOfBranch("build-my-app-main-b4c5d", "pending"),
        status: undefined,
      },
    ],
    ["Pending", runOfBranch("build-my-app-main-b4c5d", "pending")],
    ["Running", runOfBranch("build-my-app-main-b4c5d", "running")],
    ["Cancelling", runOfBranch("build-my-app-main-b4c5d", "cancelling")],
  ])(
    "a run of the Branch with the status %s gives 409 build_in_progress",
    async (_, run) => {
      primeCluster([run]);

      const res = await build({}, { namespace: "edp", project: "my-app" });

      expect(res.statusCode).toBe(409);
      expect(res.json<ErrorBody>().error.reason).toBe("build_in_progress");
      expect(k8s.createResource).not.toHaveBeenCalled();
    }
  );

  it("an older run in progress beside a newer ended run gives 409 with the run in progress", async () => {
    primeCluster([
      runOfBranch("build-my-app-main-q2w4z", "succeeded"),
      runOfBranch("build-my-app-main-b4c5d", "running"),
    ]);

    const res = await build({}, { namespace: "edp" });

    expect(res.statusCode).toBe(409);
    expect(res.json<ErrorBody>().error.message).toContain(
      "the PipelineRun build-my-app-main-b4c5d in the namespace edp"
    );
  });

  it("a build in progress of another Branch, or an ended build of this Branch, does not stop the build", async () => {
    primeCluster([
      createMockPipelineRun({
        name: "build-my-app-feature-login-b4c5d",
        namespace: "edp",
        codebase: "my-app",
        branch: FEATURE_BRANCH.metadata.name,
        pipelineType: pipelineType.build,
        status: "running",
      }),
      createMockPipelineRun({
        name: "build-my-app-main-q2w4z",
        namespace: "edp",
        codebase: "my-app",
        branch: BRANCH.metadata.name,
        pipelineType: pipelineType.build,
        status: "failed",
      }),
    ]);

    const res = await build({}, { namespace: "edp", project: "my-app" });

    expect(res.statusCode).toBe(201);
    expect(k8s.createResource).toHaveBeenCalledOnce();
  });
});

describe("POST /rest/v1/projects/{project}/branches/{branch}/builds: the new Build run", () => {
  const RESULT_ANNOTATIONS = "results.tekton.dev/resultAnnotations";

  interface CreatedBody {
    kind: "created";
    pipelineRun: Record<string, unknown>;
  }

  beforeEach(() => {
    sessionUser = mockSession.user;
    vi.stubEnv("DEFAULT_CLUSTER_NAME", "main");
    primeCluster();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  function createdDraft() {
    return k8s.createResource.mock.calls[0][2] as {
      metadata: {
        generateName: string;
        labels: Record<string, string>;
        annotations: Record<string, string>;
      };
    };
  }

  it("a request answers 201 with the PipelineRun object of the new run and no row", async () => {
    const res = await build({}, { namespace: "edp", project: "my-app" });

    expect(res.statusCode).toBe(201);
    const body = res.json<CreatedBody>();
    expect(body).toEqual({
      kind: "created",
      pipelineRun: {
        name: `build-my-app-main-a1b2c-${GENERATED_SUFFIX}`,
        namespace: "edp",
        project: "my-app",
        branch: "main",
        sourceBranch: null,
        changeNumber: null,
        changeUrl: null,
        author: null,
        type: "build",
        pipeline: "build",
        deployment: null,
        environment: null,
        status: "Pending",
        message: null,
        startTime: null,
        completionTime: null,
        commitSha: null,
        gitTag: null,
        rerunOf: null,
        autoDeploy: false,
        versions: null,
        origin: "live",
        portalUrl: `http://localhost:8000/c/main/cicd/pipelineruns/edp/build-my-app-main-a1b2c-${GENERATED_SUFFIX}`,
      },
    });
  });

  it("the Project and the Branch of the path label the new run", async () => {
    await build({}, { namespace: "edp", project: "my-app" });

    expect(createdDraft().metadata.labels).toMatchObject({
      "app.edp.epam.com/codebase": "my-app",
      "app.edp.epam.com/codebasebranch": BRANCH.metadata.name,
      "app.edp.epam.com/pipelinetype": "build",
    });
  });

  it("a body field codebase gives 400 invalid_input and starts nothing", async () => {
    const res = await build(
      {},
      { namespace: "edp", project: "my-app", codebase: "my-app" }
    );

    expect(res.statusCode).toBe(400);
    expect(res.json<ErrorBody>().error.reason).toBe("invalid_input");
    expect(k8s.getResource).not.toHaveBeenCalled();
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("a body field project or branch does not replace the path", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/projects/my-app/branches/main/builds",
      payload: { namespace: "edp", project: "ghost", branch: "gone" },
    });

    expect(res.statusCode).toBe(201);
    expect(res.json<CreatedBody>().pipelineRun).toMatchObject({
      project: "my-app",
      branch: "main",
    });
  });

  it("a Branch name with a slash, each slash sent as %2F, starts the build of that Branch", async () => {
    const request = buildRequest({
      namespace: "edp",
      project: "my-app",
      branch: "feature/login",
    });
    expect(request.url).toBe(
      "/rest/v1/projects/my-app/branches/feature%2Flogin/builds"
    );

    const res = await app.inject({ method: "POST", ...request });

    expect(res.statusCode).toBe(201);
    expect(res.json<CreatedBody>().pipelineRun).toMatchObject({
      name: `build-my-app-feature-login-${GENERATED_SUFFIX}`,
      branch: "feature/login",
      commitSha: null,
      changeNumber: null,
    });
  });

  it("a Branch resource whose spec names a different Project is not a Branch of the Project", async () => {
    const res = await build(
      {},
      { namespace: "edp", project: "my-app", branch: "hotfix", dryRun: true }
    );

    expect(res.statusCode).toBe(404);
    expect(res.json<ErrorBody>().error).toEqual({
      code: "NOT_FOUND",
      reason: "branch_not_found",
      message: "The Project my-app has no Branch hotfix.",
    });
  });

  it("the build writes no branch name as the commit SHA of the result annotation", async () => {
    const res = await build(
      {},
      { namespace: "edp", project: "my-app", dryRun: true }
    );

    expect(res.statusCode).toBe(201);
    const manifest = res.json<{
      manifest: { metadata: { annotations: Record<string, string> } };
    }>().manifest;
    const annotations = JSON.parse(
      manifest.metadata.annotations[RESULT_ANNOTATIONS]
    ) as Record<string, string>;
    expect(annotations["app.edp.epam.com/git-commit-sha"]).toBe("");
    expect(annotations["app.edp.epam.com/git-change-number"]).toBe("");
    expect(annotations["app.edp.epam.com/git-branch"]).toBe("main");
  });

  it("a Git branch name of 40 hexadecimal characters is not the commit SHA", async () => {
    const branch = HEX_BRANCH.spec.branchName;

    const res = await build(
      {},
      { namespace: "edp", project: "my-app", branch }
    );

    expect(res.statusCode).toBe(201);
    expect(res.json<CreatedBody>().pipelineRun).toMatchObject({
      branch,
      commitSha: null,
    });
    const annotations = JSON.parse(
      createdDraft().metadata.annotations[RESULT_ANNOTATIONS]
    ) as Record<string, string>;
    expect(annotations["app.edp.epam.com/git-commit-sha"]).not.toBe(branch);
  });

  it("answers 404 for POST /rest/v1/pipelineruns/build and starts nothing", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/pipelineruns/build",
      payload: { namespace: "edp", project: "my-app", branch: "main" },
    });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({
      error: { code: "NOT_FOUND", message: "Not Found" },
    });
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("a path with an empty Branch gives 400 invalid_input and starts nothing", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/projects/my-app/branches//builds",
      payload: { namespace: "edp" },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json<ErrorBody>().error.reason).toBe("invalid_input");
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("a request with no namespace builds in the default namespace of the Portal", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "team-a");

    const res = await build({}, { project: "my-app", branch: "main" });

    expect(res.statusCode).toBe(201);
    expect(res.json<CreatedBody>().pipelineRun.namespace).toBe("team-a");
    expect(k8s.checkSelfSubjectAccess).toHaveBeenCalledWith(
      expect.objectContaining({ verb: "create", namespace: "team-a" })
    );
    expect(k8s.createResource).toHaveBeenCalledWith(
      expect.anything(),
      "team-a",
      expect.anything()
    );
  });

  it("a request with a namespace builds there and not in the default namespace", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "team-a");

    const res = await build({}, { namespace: "edp", project: "my-app" });

    expect(res.statusCode).toBe(201);
    expect(res.json<CreatedBody>().pipelineRun.namespace).toBe("edp");
  });

  it("a dry run answers the manifest only and creates nothing", async () => {
    const res = await build(
      {},
      { namespace: "edp", project: "my-app", dryRun: true }
    );

    expect(res.statusCode).toBe(201);
    expect(Object.keys(res.json())).toEqual(["kind", "manifest"]);
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("a Project with GitLab CI as the CI tool stays rejected through project", async () => {
    const gitlab = {
      ...(RESOURCES.Codebase as object),
      spec: { ciTool: "gitlab", defaultBranch: "main", gitServer: "github" },
    };
    k8s.getResource.mockImplementation(async (config: { kind: string }) => {
      if (config.kind === "Codebase") return gitlab;
      throw k8sApiError(404);
    });

    const res = await build({}, { namespace: "edp", project: "my-app" });

    expect(res.statusCode).toBe(400);
    expect(res.json<ErrorBody>().error).toEqual({
      code: "BAD_REQUEST",
      reason: "gitlab_ci_not_supported",
      message:
        "The Project my-app uses GitLab CI. This call starts Tekton builds only.",
    });
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("with no cluster name the PipelineRun object has portalUrl null", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAME", "");

    const res = await build({}, { namespace: "edp", project: "my-app" });

    expect(res.statusCode).toBe(201);
    expect(res.json<CreatedBody>().pipelineRun.portalUrl).toBeNull();
  });
});

describe("POST /rest/v1/projects/{project}/branches/{branch}/builds: invalid input", () => {
  beforeEach(() => {
    sessionUser = mockSession.user;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("a request with no namespace on a Portal with no default namespace names namespace and starts nothing", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "");
    primeCluster();

    const res = await build({}, { project: "my-app" });

    expect(res.statusCode).toBe(400);
    expect(res.json<ErrorBody>().error).toMatchObject({
      code: "BAD_REQUEST",
      reason: "invalid_input",
    });
    expect(res.json<ErrorBody>().error.message).toContain("`namespace`");
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it.each([
    ["no body", {}],
    [
      "a text body",
      {
        headers: { "content-type": "text/plain" },
        payload: '{"dryRun":false}',
      },
    ],
  ])(
    "a request with %s gives 400 invalid_input and starts nothing",
    async (_, request) => {
      vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "edp");
      primeCluster();

      const res = await app.inject({
        method: "POST",
        url: "/rest/v1/projects/my-app/branches/main/builds",
        ...request,
      });

      expect(res.statusCode).toBe(400);
      expect(res.json<ErrorBody>().error.reason).toBe("invalid_input");
      expect(k8s.createResource).not.toHaveBeenCalled();
    }
  );

  it("names 5 bad fields maximum and counts the others", async () => {
    const res = await build(
      {},
      {
        namespace: "Bad_NS",
        project: "Bad_Project",
        branch: "x".repeat(254),
        params: { "1bad": "x" },
        dryRun: "yes",
        extra: 1,
      }
    );

    expect(res.statusCode).toBe(400);
    expect(res.json<ErrorBody>().error).toEqual({
      code: "BAD_REQUEST",
      reason: "invalid_input",
      message:
        "The input is not valid. " +
        "`project` has a format that is not valid. " +
        "`namespace` has a format that is not valid. " +
        "`branch` must have 253 or fewer characters. " +
        "`params.1bad` has a format that is not valid. " +
        "`dryRun` must be a boolean. " +
        "1 more field is not valid.",
    });
  });
});

describe("POST /rest/v1/projects/{project}/branches/{branch}/builds: no internal detail", () => {
  const API_SERVER = "10.96.0.1";
  const STATUS_BODY = JSON.stringify({
    kind: "Status",
    message: `Get "https://${API_SERVER}:443/apis/tekton.dev/v1/namespaces/edp/pipelineruns": forbidden`,
  });

  beforeEach(() => {
    sessionUser = mockSession.user;
    primeCluster();
  });

  function expectNoInternals(body: string) {
    expect(body).not.toContain(API_SERVER);
    expect(body).not.toContain("Kubernetes API request failed");
    expect(body).not.toContain("Status");
    expect(body).not.toContain("ECONNREFUSED");
  }

  it.each([401, 403, 404, 409, 422, 500, 503])(
    "a Kubernetes %i with a response body sends no part of it",
    async (status) => {
      k8s.createResource.mockRejectedValue(k8sApiError(status, STATUS_BODY));

      const res = await build();

      expect(res.statusCode).toBeGreaterThanOrEqual(400);
      expectNoInternals(res.body);
    }
  );

  it("a Kubernetes 404 on the Project read sends only the names of the request", async () => {
    k8s.getResource.mockRejectedValue(k8sApiError(404, STATUS_BODY));

    const res = await build();

    expect(res.statusCode).toBe(404);
    expect(res.json<ErrorBody>().error.message).toBe(
      "The namespace edp has no Project my-app."
    );
  });

  it("a network fault of the access check sends the status phrase", async () => {
    k8s.checkSelfSubjectAccess.mockRejectedValue(
      new TypeError("fetch failed", {
        cause: new Error(`connect ECONNREFUSED ${API_SERVER}:443`),
      })
    );

    const res = await build();

    expect(res.statusCode).toBe(500);
    expect(res.json<ErrorBody>().error).toEqual({
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal Server Error",
    });
    expectNoInternals(res.body);
  });
});

describe("POST /rest/v1/projects/{project}/branches/{branch}/builds: request id and log line", () => {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  let logApp: FastifyInstance;
  let logLines: string[];

  beforeEach(async () => {
    primeCluster();
    ({ app: logApp, logLines } = await createRestTestApp("warn"));
  });

  afterEach(async () => {
    await logApp.close();
  });

  it.each([
    [
      "409 build_in_progress",
      () =>
        primeCluster([
          createMockPipelineRun({
            name: "build-my-app-main-b4c5d",
            namespace: "edp",
            codebase: "my-app",
            branch: BRANCH.metadata.name,
            pipelineType: pipelineType.build,
            status: "running",
          }),
        ]),
      { namespace: "edp", project: "my-app" },
      409,
      "a build is already running for branch 'main' of codebase 'my-app'",
    ],
    [
      "409 branch_stale",
      () => primeCluster(),
      { namespace: "edp", project: "my-app", branch: "gone" },
      409,
      "branch 'gone' of codebase 'my-app' is stale",
    ],
    [
      "404 project_not_found",
      () => undefined,
      { namespace: "edp", project: "ghost" },
      404,
      "codebase 'ghost' not found",
    ],
    [
      "403 permission_denied",
      () => k8s.checkSelfSubjectAccess.mockResolvedValue(false),
      { namespace: "edp", project: "my-app" },
      403,
      "cannot create PipelineRuns in namespace 'edp'",
    ],
    [
      "400 invalid_input of a body field codebase",
      () => undefined,
      { namespace: "edp", project: "my-app", codebase: "my-app" },
      400,
      "codebase",
    ],
  ])(
    "%s: the answer carries x-request-id, and a warn line with that reqId holds the internal error",
    async (_, prime, input, status, internal) => {
      prime();

      const res = await logApp.inject({
        method: "POST",
        ...buildRequest(input),
      });

      expect(res.statusCode).toBe(status);
      const requestId = res.headers["x-request-id"];
      expect(requestId).toMatch(UUID);
      const lines = logLines
        .map((line) => JSON.parse(line) as { reqId?: string; level: number })
        .filter((line) => line.reqId === requestId && line.level >= 40);
      expect(JSON.stringify(lines)).toContain(internal);
    }
  );
});

describe("POST /rest/v1/projects/{project}/branches/{branch}/builds: 401 log line", () => {
  it.each([
    ["no token", null, {}, "No session found."],
    [
      "an expired Portal session",
      {
        ...mockSession.user,
        secret: { idToken: "id", idTokenExpiresAt: Date.now() - 1000 },
      },
      {},
      "Token has expired. Please log in again.",
    ],
    [
      "a token that the cluster rejects",
      null,
      { authorization: `Bearer ${serviceAccountToken(3600)}` },
      "The service account token was rejected by the cluster",
    ],
  ])(
    "%s: 401 with x-request-id, and a warn line with that reqId holds the internal error",
    async (_, sessionUser, headers, internal) => {
      k8s.getSelfSubjectReview.mockRejectedValue(k8sApiError(401));
      const { app: logApp, logLines } = await createRestTestApp(
        "warn",
        sessionUser
      );

      try {
        const res = await logApp.inject({
          method: "POST",
          headers,
          ...buildRequest({ namespace: "edp", project: "my-app" }),
        });

        expect(res.statusCode).toBe(401);
        const requestId = res.headers["x-request-id"];
        const lines = logLines
          .map((line) => JSON.parse(line) as { reqId?: string; level: number })
          .filter((line) => line.reqId === requestId && line.level >= 40);
        expect(JSON.stringify(lines)).toContain(internal);
      } finally {
        await logApp.close();
      }
    }
  );
});

describe("POST /rest/v1/projects/{project}/branches/{branch}/builds: the Git source of the run", () => {
  const original = { ...RESOURCES };

  beforeEach(() => {
    sessionUser = mockSession.user;
    vi.stubEnv("DEFAULT_CLUSTER_NAME", "main");
    primeCluster();
    RESOURCES.Codebase = {
      metadata: { name: "my-app", namespace: "edp" },
      spec: {
        ciTool: "tekton",
        defaultBranch: "main",
        gitServer: "github",
        gitUrlPath: "/org/my-app",
      },
    };
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    Object.assign(RESOURCES, original);
  });

  async function gitSourceOfBuild() {
    const res = await build({}, { namespace: "edp", project: "my-app" });

    expect(res.statusCode).toBe(201);
    const { spec } = k8s.createResource.mock.calls[0][2] as {
      spec: {
        params: { name: string; value: string }[];
        workspaces: { name: string; secret?: { secretName: string } }[];
      };
    };
    return {
      url: spec.params.find(({ name }) => name === "git-source-url")?.value,
      workspace: spec.workspaces.find(({ secret }) => secret),
    };
  }

  const template = (workspace: string, secretName: string) =>
    gitTriggerTemplate("github-build-template", workspace, secretName);
  const server = (spec: Record<string, unknown>) =>
    gitServerOf("github", "github.com", spec);

  it.each([
    {
      platform: "edp-tekton 0.30.0, GitServer with nameSshKeySecret",
      triggerTemplate: template("ssh-creds", "ci-github"),
      gitServer: server(SSH_GIT_SERVER),
      url: "git@github.com:org/my-app",
      workspace: { name: "ssh-creds", secret: { secretName: "ci-github" } },
    },
    {
      platform: "edp-tekton 0.31.0, GitServer with nameSshKeySecret",
      triggerTemplate: template("git-creds", "$(tt.params.gitSecretName)"),
      gitServer: server(SSH_GIT_SERVER),
      url: "git@github.com:org/my-app",
      workspace: { name: "git-creds", secret: { secretName: "ci-git" } },
    },
    {
      platform: "edp-tekton 0.31.0, GitServer with secretRef",
      triggerTemplate: template("git-creds", "$(tt.params.gitSecretName)"),
      gitServer: server(HTTPS_GIT_SERVER),
      url: "https://github.com/org/my-app.git",
      workspace: { name: "git-creds", secret: { secretName: "git-token" } },
    },
  ])("$platform", async ({ triggerTemplate, gitServer, url, workspace }) => {
    RESOURCES.TriggerTemplate = triggerTemplate;
    RESOURCES.GitServer = gitServer;

    expect(await gitSourceOfBuild()).toEqual({ url, workspace });
  });
});
