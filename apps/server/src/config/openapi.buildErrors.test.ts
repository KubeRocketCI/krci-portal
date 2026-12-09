import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { createMockPipelineRun, pipelineType } from "@my-project/shared";
import { k8sApiError } from "@my-project/trpc/__mocks__/k8sApiError.js";
import { mockSession } from "@my-project/trpc/__mocks__/session.js";
import { makeJwt } from "@my-project/trpc/__mocks__/token.js";
import { createRegisterOpenApiOptions } from "./__fixtures__/registerOpenApiOptions.js";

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

const BUILD = { namespace: "edp", codebase: "my-app", branch: "main" };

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
  app = Fastify({ logger: false });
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
  metadata: { name: "my-app-main-a1b2c", namespace: "edp" },
  spec: {
    branchName: "main",
    codebaseName: "my-app",
    pipelines: { build: "build" },
  },
  status: { status: "created" },
};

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
  k8s.listResource.mockImplementation(async (config: { kind: string }) => ({
    items: config.kind === "CodebaseBranch" ? [BRANCH] : pipelineRuns,
    metadata: {},
  }));
}

function build(headers: Record<string, string> = {}, payload: unknown = BUILD) {
  return app.inject({
    method: "POST",
    url: "/rest/v1/pipelineruns/build",
    headers,
    payload: payload as Record<string, unknown>,
  });
}

describe("POST /rest/v1/pipelineruns/build: token faults", () => {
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

describe("POST /rest/v1/pipelineruns/build: Kubernetes faults", () => {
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

describe("POST /rest/v1/pipelineruns/build: permission faults", () => {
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

    expect(res.statusCode).toBe(200);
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

describe("POST /rest/v1/pipelineruns/build: input faults", () => {
  beforeEach(() => {
    sessionUser = mockSession.user;
    primeCluster();
  });

  it.each([
    [
      "a wrong Project",
      "codebase_not_found",
      { codebase: "ghost" },
      "The namespace edp has no Project ghost.",
    ],
    [
      "a wrong Branch",
      "codebase_branch_not_found",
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
        pipelineType: pipelineType.build,
        status: "running",
      }),
    ]);

    const res = await build();

    expect(res.statusCode).toBe(409);
    expect(res.json<ErrorBody>().error).toEqual({
      code: "CONFLICT",
      reason: "build_in_progress",
      message:
        "A build of this Branch is in progress: the PipelineRun build-my-app-main-x9k2p in the namespace edp. " +
        "Start a new build after this PipelineRun ends.",
    });
  });
});

describe("POST /rest/v1/pipelineruns/build: invalid input", () => {
  beforeEach(() => {
    sessionUser = mockSession.user;
  });

  it("names the bad field and its rule", async () => {
    const res = await build({}, { namespace: "edp" });

    expect(res.statusCode).toBe(400);
    expect(res.json<ErrorBody>().error).toEqual({
      code: "BAD_REQUEST",
      reason: "invalid_input",
      message: "The input is not valid. `codebase` is required.",
    });
  });

  it("names 5 bad fields maximum and counts the others", async () => {
    const res = await build(
      {},
      {
        namespace: "Bad_NS",
        branch: "",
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
        "`namespace` has a format that is not valid. " +
        "`codebase` is required. " +
        "`branch` must have 1 or more characters. " +
        "`params.1bad` has a format that is not valid. " +
        "`dryRun` must be a boolean. " +
        "1 more field is not valid.",
    });
  });
});

describe("POST /rest/v1/pipelineruns/build: no internal detail", () => {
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
