import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BUILD_MANAGED_PARAM_NAMES } from "@my-project/shared";
import Fastify, { type FastifyInstance } from "fastify";
import { TRPCError } from "@trpc/server";
import { createRegisterOpenApiOptions } from "./__fixtures__/registerOpenApiOptions.js";

const stubCaller = vi.hoisted(() => ({
  pipelineRun: {
    start: vi.fn(),
    build: vi.fn(),
    stop: vi.fn(),
  },
}));

vi.mock("@my-project/trpc", async (importActual) => {
  const actual = await importActual<typeof import("@my-project/trpc")>();
  return {
    ...actual,
    createContext: vi.fn().mockReturnValue({}),
    createCaller: vi.fn().mockReturnValue(stubCaller),
  };
});

import { registerOpenApi } from "./openapi.js";

function buildFastify(): FastifyInstance {
  const app = Fastify({ logger: false });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  app.decorateRequest("session", null as any);

  registerOpenApi(app, createRegisterOpenApiOptions());

  return app;
}

/** An answer of a created run that the output schema of start and build accepts. */
function createdAnswer(name: string) {
  return {
    kind: "created",
    row: {
      name,
      status: "Pending",
      project: "my-app",
      pr: "",
      author: "",
      type: "build",
      started: "",
      duration: "",
    },
    pipelineRun: {
      name,
      namespace: "edp",
      project: "my-app",
      branch: null,
      sourceBranch: null,
      changeNumber: null,
      changeUrl: null,
      author: null,
      type: "build",
      pipeline: "foo-build",
      deployment: null,
      environment: null,
      status: "Pending",
      message: null,
      startTime: null,
      completionTime: null,
      commitSha: null,
      origin: "live",
      portalUrl: null,
    },
  };
}

const BASE_PAYLOAD = {
  namespace: "edp",
  pipeline: "foo-build",
};

describe("POST /rest/v1/pipelineruns/start", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = buildFastify();
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it("happy path — forwards body to caller.pipelineRun.start and returns created row", async () => {
    const answer = createdAnswer("foo-build-run-x9k2p");
    stubCaller.pipelineRun.start.mockResolvedValue(answer);

    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/pipelineruns/start",
      payload: {
        ...BASE_PAYLOAD,
        params: { "git-revision": "main" },
        labels: { "app.edp.epam.com/codebase": "my-app" },
      },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(answer);
    expect(stubCaller.pipelineRun.start).toHaveBeenCalledWith(
      expect.objectContaining({
        pipeline: "foo-build",
        params: { "git-revision": "main" },
      })
    );
  });

  it("dry-run path — forwards dryRun=true and returns manifest", async () => {
    stubCaller.pipelineRun.start.mockResolvedValue({
      kind: "dryRun",
      manifest: { apiVersion: "tekton.dev/v1", kind: "PipelineRun" },
    });

    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/pipelineruns/start",
      payload: { ...BASE_PAYLOAD, dryRun: true },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{
      kind: string;
      manifest: Record<string, unknown>;
    }>();
    expect(body.kind).toBe("dryRun");
    expect(body.manifest.kind).toBe("PipelineRun");
    expect(body.manifest.apiVersion).toBe("tekton.dev/v1");
  });

  it("Pipeline NOT_FOUND surfaces the reason and its public message, never the verbatim message", async () => {
    stubCaller.pipelineRun.start.mockRejectedValue(
      new TRPCError({
        code: "NOT_FOUND",
        message: "SENTINEL pipeline 'ghost' not found",
        cause: {
          source: "k8s",
          reason: "pipeline_not_found",
          params: { pipeline: "ghost", namespace: "edp" },
        },
      })
    );

    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/pipelineruns/start",
      payload: { ...BASE_PAYLOAD, pipeline: "ghost" },
    });

    expect(res.statusCode).toBe(404);
    const body = res.json<{
      error: { code: string; reason?: string; message: string };
    }>();
    expect(body.error.code).toBe("NOT_FOUND");
    expect(body.error.reason).toBe("pipeline_not_found");
    expect(body.error.message).toBe("The namespace edp has no Pipeline ghost.");
    expect(res.body).not.toContain("SENTINEL");
  });

  it("TriggerTemplate NOT_FOUND surfaces trigger_template_not_found reason", async () => {
    stubCaller.pipelineRun.start.mockRejectedValue(
      new TRPCError({
        code: "NOT_FOUND",
        message:
          "SENTINEL pipeline 'foo-build' references TriggerTemplate 'foo-tt' which does not exist",
        cause: {
          source: "k8s",
          reason: "trigger_template_not_found",
          params: { triggerTemplate: "foo-tt", namespace: "edp" },
        },
      })
    );

    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/pipelineruns/start",
      payload: { ...BASE_PAYLOAD },
    });

    expect(res.statusCode).toBe(404);
    const body = res.json<{
      error: { code: string; reason?: string; message: string };
    }>();
    expect(body.error.reason).toBe("trigger_template_not_found");
    expect(body.error.message).toBe(
      "The namespace edp has no TriggerTemplate foo-tt. A platform administrator adds the TriggerTemplate."
    );
    expect(res.body).not.toContain("SENTINEL");
  });

  it("malformed TT label — BAD_REQUEST surfaces malformed_trigger_template_label reason", async () => {
    stubCaller.pipelineRun.start.mockRejectedValue(
      new TRPCError({
        code: "BAD_REQUEST",
        message: "pipeline 'foo-build' has malformed TriggerTemplate label",
        cause: {
          source: "validation",
          reason: "malformed_trigger_template_label",
        },
      })
    );

    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/pipelineruns/start",
      payload: { ...BASE_PAYLOAD },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json<{ error: { code: string; reason?: string } }>();
    expect(body.error.reason).toBe("malformed_trigger_template_label");
  });

  it("error response omits reason when cause does not provide one", async () => {
    stubCaller.pipelineRun.start.mockRejectedValue(
      new TRPCError({ code: "NOT_FOUND", message: "internal detail" })
    );

    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/pipelineruns/start",
      payload: { ...BASE_PAYLOAD, pipeline: "ghost" },
    });

    expect(res.statusCode).toBe(404);
    const body = res.json<{
      error: { code: string; reason?: string; message: string };
    }>();
    expect(body.error.reason).toBeUndefined();
    expect(body.error.message).toBe("Not Found");
    expect(res.body).not.toContain("internal detail");
  });

  it("RBAC denied — TRPCError FORBIDDEN → HTTP 403", async () => {
    stubCaller.pipelineRun.start.mockRejectedValue(
      new TRPCError({ code: "FORBIDDEN", message: "permission denied" })
    );

    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/pipelineruns/start",
      payload: { ...BASE_PAYLOAD },
    });

    expect(res.statusCode).toBe(403);
  });

  it("upstream failure — TRPCError INTERNAL_SERVER_ERROR → HTTP 500", async () => {
    stubCaller.pipelineRun.start.mockRejectedValue(
      new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "boom" })
    );

    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/pipelineruns/start",
      payload: { ...BASE_PAYLOAD },
    });

    expect(res.statusCode).toBe(500);
  });
});

const BUILD_PAYLOAD = {
  namespace: "edp",
  codebase: "my-app",
};

describe("POST /rest/v1/pipelineruns/build", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = buildFastify();
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it("happy path — forwards body to caller.pipelineRun.build and returns created row", async () => {
    const answer = createdAnswer("build-my-app-main-a1b2c-x9k2p");
    stubCaller.pipelineRun.build.mockResolvedValue(answer);

    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/pipelineruns/build",
      payload: {
        ...BUILD_PAYLOAD,
        branch: "feat/x",
        params: { "image-tag": "v1" },
      },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(answer);
    expect(stubCaller.pipelineRun.build).toHaveBeenCalledWith({
      namespace: "edp",
      codebase: "my-app",
      branch: "feat/x",
      params: { "image-tag": "v1" },
    });
  });

  it("dry-run path — forwards dryRun=true and returns manifest", async () => {
    stubCaller.pipelineRun.build.mockResolvedValue({
      kind: "dryRun",
      manifest: { apiVersion: "tekton.dev/v1", kind: "PipelineRun" },
    });

    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/pipelineruns/build",
      payload: { ...BUILD_PAYLOAD, dryRun: true },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{
      kind: string;
      manifest: Record<string, unknown>;
    }>();
    expect(body.kind).toBe("dryRun");
    expect(body.manifest.kind).toBe("PipelineRun");
    expect(stubCaller.pipelineRun.build).toHaveBeenCalledWith({
      namespace: "edp",
      codebase: "my-app",
      dryRun: true,
    });
  });

  const REJECTIONS: Array<{
    name: string;
    error: {
      code: TRPCError["code"];
      message: string;
      reason?: string;
      params?: Record<string, string>;
    };
    payload: Record<string, unknown>;
    status: number;
    publicMessage: string;
    mustNotLeak: string[];
  }> = [
    {
      name: "managed param override",
      error: {
        code: "BAD_REQUEST",
        message:
          "param 'git-source-url' is derived from the codebase and branch and cannot be overridden",
        reason: "managed_param_override",
        params: { param: "git-source-url" },
      },
      payload: {
        ...BUILD_PAYLOAD,
        params: { "git-source-url": "ssh://evil/repo" },
      },
      status: 400,
      publicMessage:
        "The parameter git-source-url comes from the Project and the Branch. Remove it from the request.",
      mustNotLeak: ["evil"],
    },
    {
      name: "branch not found",
      error: {
        code: "NOT_FOUND",
        message: "branch 'ghost' of codebase 'my-app' not found",
        reason: "codebase_branch_not_found",
        params: { project: "my-app", branch: "ghost" },
      },
      payload: { ...BUILD_PAYLOAD, branch: "ghost" },
      status: 404,
      publicMessage: "The Project my-app has no Branch ghost.",
      mustNotLeak: ["codebase 'my-app' not found"],
    },
    {
      name: "build already running",
      error: {
        code: "CONFLICT",
        message:
          "a build is already running for branch 'main' of codebase 'my-app'",
        reason: "build_in_progress",
        params: { pipelineRun: "build-my-app-main-x9k2p", namespace: "edp" },
      },
      payload: BUILD_PAYLOAD,
      status: 409,
      publicMessage:
        "A build of this Branch is in progress: the PipelineRun build-my-app-main-x9k2p in the namespace edp. " +
        "Start a new build after this PipelineRun ends.",
      mustNotLeak: [],
    },
    {
      name: "truncated list",
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "CodebaseBranch list in namespace 'edp' was truncated",
        reason: "list_truncated",
        params: { kind: "CodebaseBranch", namespace: "edp" },
      },
      payload: BUILD_PAYLOAD,
      status: 500,
      publicMessage:
        "The Kubernetes API returned a part of the CodebaseBranch list in the namespace edp. Call again.",
      mustNotLeak: [],
    },
    {
      name: "cause without a reason",
      error: { code: "FORBIDDEN", message: "internal detail" },
      payload: BUILD_PAYLOAD,
      status: 403,
      publicMessage: "Forbidden",
      mustNotLeak: ["internal detail"],
    },
  ];

  it.each(REJECTIONS)(
    "$name — HTTP $status carries the reason and its public message only",
    async ({ error, payload, status, publicMessage, mustNotLeak }) => {
      stubCaller.pipelineRun.build.mockRejectedValue(
        new TRPCError({
          code: error.code,
          message: error.message,
          cause: error.reason
            ? {
                source: "validation",
                reason: error.reason,
                params: error.params,
              }
            : undefined,
        })
      );

      const res = await app.inject({
        method: "POST",
        url: "/rest/v1/pipelineruns/build",
        payload,
      });

      expect(res.statusCode).toBe(status);
      const body = res.json<{
        error: { code: string; reason?: string; message: string };
      }>();
      expect(body.error.code).toBe(error.code);
      expect(body.error.reason).toBe(error.reason);
      expect(body.error.message).toBe(publicMessage);
      for (const secret of mustNotLeak) {
        expect(res.body).not.toContain(secret);
      }
    }
  );
});

const STOP_PAYLOAD = {
  runs: [
    { namespace: "edp", name: "run-a" },
    { namespace: "edp", name: "run-b" },
  ],
};

describe("POST /rest/v1/pipelineruns/stop", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = buildFastify();
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it("forwards the runs to caller.pipelineRun.stop and returns per-run outcomes with HTTP 200", async () => {
    const output = {
      results: [
        { namespace: "edp", name: "run-a", result: "stopping" },
        {
          namespace: "edp",
          name: "run-b",
          result: "failed",
          reason: "forbidden",
        },
      ],
      summary: { stopping: 1, skipped: 0, failed: 1 },
    };
    stubCaller.pipelineRun.stop.mockResolvedValue(output);

    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/pipelineruns/stop",
      payload: STOP_PAYLOAD,
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual(output);
    expect(stubCaller.pipelineRun.stop).toHaveBeenCalledWith(STOP_PAYLOAD);
  });

  it("invalid input — BAD_REQUEST → HTTP 400 with the static phrase only", async () => {
    stubCaller.pipelineRun.stop.mockRejectedValue(
      new TRPCError({ code: "BAD_REQUEST", message: "Invalid name" })
    );

    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/pipelineruns/stop",
      payload: { runs: [] },
    });

    expect(res.statusCode).toBe(400);
    const body = res.json<{ error: { code: string; message: string } }>();
    expect(body.error).toEqual({ code: "BAD_REQUEST", message: "Bad Request" });
  });
});

describe("GET /rest/v1/openapi.json", () => {
  async function getOpenApiDocument() {
    const app = buildFastify();
    await app.ready();

    try {
      const res = await app.inject({
        method: "GET",
        url: "/rest/v1/openapi.json",
      });
      expect(res.statusCode).toBe(200);
      return res.json();
    } finally {
      await app.close();
    }
  }

  it("publishes the stop outcome as a flat object for generated clients", async () => {
    const doc = await getOpenApiDocument();
    const outcomeSchema =
      doc.paths?.["/v1/pipelineruns/stop"]?.post?.responses?.["200"]?.content?.[
        "application/json"
      ]?.schema?.properties?.results?.items;

    expect(outcomeSchema?.oneOf).toBeUndefined();
    expect(outcomeSchema?.properties?.result?.enum).toEqual([
      "stopping",
      "skipped",
      "failed",
    ]);
    expect(outcomeSchema?.properties?.reason?.enum).toEqual([
      "already_done",
      "already_stopping",
      "not_found",
      "forbidden",
      "error",
    ]);
  });

  it("publishes a summary of the start, stop and build routes", async () => {
    const doc = await getOpenApiDocument();

    expect(doc.paths["/v1/pipelineruns/build"].post.summary).toBe(
      "Start a Build run of a Project Branch"
    );
    expect(doc.paths["/v1/pipelineruns/start"].post.summary).toBe(
      "Start a PipelineRun of a Pipeline"
    );
    expect(doc.paths["/v1/pipelineruns/stop"].post.summary).toBe(
      "Stop PipelineRuns that are in progress"
    );
  });

  it("publishes the namespace as optional on the start request and on each run of the stop request", async () => {
    const doc = await getOpenApiDocument();
    const requestSchema = (route: string) =>
      doc.paths[route].post.requestBody.content["application/json"].schema;

    expect(requestSchema("/v1/pipelineruns/start").required).toEqual([
      "pipeline",
    ]);
    expect(
      requestSchema("/v1/pipelineruns/stop").properties.runs.items.required
    ).toEqual(["name"]);
  });

  it("publishes the namespace as required on each stop outcome", async () => {
    const doc = await getOpenApiDocument();
    const outcomeSchema =
      doc.paths["/v1/pipelineruns/stop"].post.responses["200"].content[
        "application/json"
      ].schema.properties.results.items;

    expect(outcomeSchema.required).toEqual(["namespace", "name", "result"]);
  });

  it("publishes the answer of a created run in one form on the start and build routes", async () => {
    const doc = await getOpenApiDocument();
    const created = (route: string) =>
      doc.paths[route].post.responses["200"].content[
        "application/json"
      ].schema.oneOf.find(
        (member: { properties: { kind: { enum: string[] } } }) =>
          member.properties.kind.enum[0] === "created"
      );
    const start = created("/v1/pipelineruns/start");

    expect(start.required).toEqual(["kind", "row", "pipelineRun"]);
    expect(start.properties.row.deprecated).toBe(true);
    expect(start).toEqual(created("/v1/pipelineruns/build"));
  });

  it("publishes the build managed params on the live document", async () => {
    const doc = await getOpenApiDocument();
    const paramsSchema =
      doc.paths?.["/v1/pipelineruns/build"]?.post?.requestBody?.content?.[
        "application/json"
      ]?.schema?.properties?.params;

    expect(paramsSchema?.["x-krci-managed-params"]).toEqual([
      ...BUILD_MANAGED_PARAM_NAMES,
    ]);
  });
});
