import { describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";
import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { STATUS_CODES } from "node:http";
import {
  HttpCancelledError,
  HttpNetworkError,
  HttpNotConfiguredError,
  HttpStatusError,
  HttpTimeoutError,
  REST_ERROR_REASONS,
  type RestErrorParams,
  type RestErrorReason,
} from "@my-project/trpc";
import { restErrorResponse, sendRestError } from "./rest-errors.js";

// Planted in every upstream-derived field. Must never reach a response body.
const SENTINEL = "SENTINEL-LEAK";

function statusError(status: number): HttpStatusError {
  return new HttpStatusError({
    service: "Dependency-Track",
    url: `https://${SENTINEL}/api/v1/project`,
    status,
    statusText: SENTINEL,
    body: `{"detail":"${SENTINEL}"}`,
  });
}

/** Message parameters of each public tag. */
const SAMPLE_PARAMS: { [R in RestErrorReason]: RestErrorParams<R> } = {
  archive_not_configured: {},
  archive_unreachable: {},
  branch_ambiguous: { project: "my-app", branch: "main" },
  branch_exists: { project: "my-app", branch: "main" },
  branch_not_found: { project: "my-app", branch: "main" },
  branch_not_ready: { project: "my-app", branch: "main" },
  branch_stale: { project: "my-app", branch: "feature" },
  build_in_progress: { pipelineRun: "build-main-x1", namespace: "edp" },
  build_pipeline_not_configured: { project: "my-app", branch: "main" },
  build_template_misconfigured: { triggerTemplate: "github-build-template" },
  deploy_in_progress: {
    pipelineRun: "deploy-my-pipe-dev-x1",
    namespace: "edp",
  },
  deploy_template_misconfigured: { triggerTemplate: "deploy" },
  deploy_template_not_found: {
    deployment: "my-pipe",
    environment: "dev",
    namespace: "edp",
    triggerTemplate: "deploy",
  },
  deployment_not_found: { deployment: "my-pipe", namespace: "edp" },
  environment_not_found: { deployment: "my-pipe", environment: "dev" },
  git_server_not_found: { project: "my-app", gitServer: "github" },
  gitlab_ci_not_supported: { project: "my-app" },
  invalid_input: {
    fields: [{ field: "lines", rule: "must be 1000 or less" }],
    more: 0,
  },
  list_truncated: { kind: "CodebaseBranch", namespace: "edp" },
  malformed_trigger_template_label: { pipeline: "build" },
  managed_param_override: { param: "git-source-url" },
  param_not_declared: {
    param: "image",
    pipeline: "build-pipeline",
    type: "array",
  },
  permission_denied: {
    verb: "get",
    namespace: "edp",
    resource: "PipelineRuns",
  },
  pipeline_not_found: { pipeline: "build", namespace: "edp" },
  pipelinerun_not_found: { pipelineRun: "build-main-x1", namespace: "edp" },
  project_not_found: { project: "my-app", namespace: "edp" },
  project_not_in_deployment: { deployment: "my-pipe", projects: ["my-lib"] },
  project_version_missing: { deployment: "my-pipe", projects: ["my-app"] },
  rerun_superseded: {
    pipelineRun: "build-main-x1",
    newerPipelineRun: "build-main-x2",
    namespace: "edp",
    scope: "branch",
  },
  task_not_found: { task: "compile", pipelineRun: "build-main-x1" },
  trigger_template_not_found: {
    triggerTemplate: "github-build-template",
    namespace: "edp",
  },
  unauthenticated: { token: "expired" },
  version_not_found: {
    project: "my-app",
    version: "1.0.0",
    sourceBranch: "main",
  },
};

/** Issues of a real parse: the missing-value rule reads the default message of Zod. */
const MISSING_STRING = z.string().safeParse(undefined).error!.issues[0];
const MISSING_UNKNOWN = z.object({ a: z.unknown() }).safeParse({}).error!
  .issues[0];

/** A tRPC input failure: BAD_REQUEST with the `ZodError` as cause. */
function inputError(issues: unknown[]): TRPCError {
  return new TRPCError({
    code: "BAD_REQUEST",
    message: SENTINEL,
    cause: Object.assign(new Error(SENTINEL), { name: "ZodError", issues }),
  });
}

/** Mirrors tRPC wrapping a thrown non-TRPCError inside a procedure. */
function wrapped(
  cause: unknown,
  code: TRPCError["code"] = "INTERNAL_SERVER_ERROR"
): TRPCError {
  return new TRPCError({ code, message: SENTINEL, cause });
}

describe("restErrorResponse — upstream failures", () => {
  it.each([401, 403, 429, 500, 502, 503])(
    "maps an upstream %i to 502 BAD_GATEWAY with a static body",
    (status) => {
      const result = restErrorResponse(wrapped(statusError(status)));

      expect(result).toMatchObject({
        status: 502,
        body: { error: { code: "BAD_GATEWAY", message: "Bad Gateway" } },
      });
    }
  );

  it("finds the HttpError two wrappers deep", () => {
    const error = wrapped(wrapped(statusError(500)));

    expect(restErrorResponse(error)?.status).toBe(502);
  });

  it("accepts an unwrapped HttpError", () => {
    expect(restErrorResponse(statusError(500))?.status).toBe(502);
  });

  it("maps a network failure to 503", () => {
    const error = wrapped(
      new HttpNetworkError("Dependency-Track", {
        cause: new TypeError("fetch failed"),
      })
    );

    expect(restErrorResponse(error)).toMatchObject({
      status: 503,
      body: {
        error: { code: "SERVICE_UNAVAILABLE", message: "Service Unavailable" },
      },
    });
  });

  it("maps a timeout to 504", () => {
    const error = wrapped(
      new HttpTimeoutError("Dependency-Track", 30_000, true)
    );

    expect(restErrorResponse(error)).toMatchObject({
      status: 504,
      body: { error: { code: "GATEWAY_TIMEOUT", message: "Gateway Timeout" } },
    });
  });

  it("maps not-configured to 503 naming the service", () => {
    const error = wrapped(new HttpNotConfiguredError("Dependency-Track"));

    expect(restErrorResponse(error)).toMatchObject({
      status: 503,
      body: {
        error: {
          code: "SERVICE_UNAVAILABLE",
          message: "Dependency-Track integration is not configured",
        },
      },
    });
  });

  it("maps not-configured for an unknown service to a generic 503 and logs it", () => {
    const error = wrapped(new HttpNotConfiguredError(SENTINEL));

    expect(restErrorResponse(error)).toEqual({
      status: 503,
      body: {
        error: { code: "SERVICE_UNAVAILABLE", message: "Service Unavailable" },
      },
      shouldLog: true,
    });
  });

  it("logs upstream failures but not tRPC client errors", () => {
    expect(restErrorResponse(wrapped(statusError(500))).shouldLog).toBe(true);
    expect(
      restErrorResponse(new TRPCError({ code: "NOT_FOUND" })).shouldLog
    ).toBe(false);
  });

  it.each([
    ["NOT_FOUND", 404],
    ["FORBIDDEN", 403],
    ["CONFLICT", 409],
    ["TOO_MANY_REQUESTS", 429],
  ] as const)(
    "keeps an explicit %s chosen by the procedure over the upstream status",
    (code, status) => {
      const result = restErrorResponse(wrapped(statusError(500), code));

      expect(result).toEqual({
        status,
        body: { error: { code, message: STATUS_CODES[status] } },
        shouldLog: false,
      });
    }
  );

  it("maps a handler abort on req.signal to 499 without logging", () => {
    const error = new DOMException("fetchAllComponents aborted", "AbortError");
    expect(restErrorResponse(error)).toEqual({
      status: 499,
      body: {
        error: {
          code: "CLIENT_CLOSED_REQUEST",
          message: "Client Closed Request",
        },
      },
      shouldLog: false,
    });
  });

  it("maps an abort that tRPC wrapped in a TRPCError to 499 without logging", () => {
    const error = new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "aborted",
      cause: new DOMException("fetchAllComponents aborted", "AbortError"),
    });
    expect(restErrorResponse(error)).toMatchObject({
      status: 499,
      shouldLog: false,
    });
  });

  it("gives a bare CLIENT_CLOSED_REQUEST the same phrase as a cancelled upstream call", () => {
    const bare = restErrorResponse(
      new TRPCError({ code: "CLIENT_CLOSED_REQUEST" })
    );
    const cancelled = restErrorResponse(
      wrapped(
        new HttpCancelledError("Dependency-Track"),
        "CLIENT_CLOSED_REQUEST"
      )
    );
    expect(bare.status).toBe(499);
    expect(bare.body).toEqual(cancelled.body);
    expect(bare.body.error.message).toBe("Client Closed Request");
  });

  it("maps a timeout to 504 even when the procedure coded it TIMEOUT", () => {
    const error = wrapped(new HttpTimeoutError("x", 1, true), "TIMEOUT");

    expect(restErrorResponse(error).status).toBe(504);
  });

  it("maps an upstream 404 the procedure did not translate to 502", () => {
    expect(restErrorResponse(wrapped(statusError(404)))?.status).toBe(502);
  });

  it.each(["CLIENT_CLOSED_REQUEST", "INTERNAL_SERVER_ERROR"] as const)(
    "maps a cancelled request wrapped as %s to 499",
    (code) => {
      const error = wrapped(new HttpCancelledError("Dependency-Track"), code);

      expect(restErrorResponse(error)).toMatchObject({
        status: 499,
        body: {
          error: {
            code: "CLIENT_CLOSED_REQUEST",
            message: "Client Closed Request",
          },
        },
      });
    }
  );

  it.each([
    ["status", wrapped(statusError(500))],
    ["network", wrapped(new HttpNetworkError("x"))],
    ["timeout", wrapped(new HttpTimeoutError("x", 1, true))],
    ["not configured", wrapped(new HttpNotConfiguredError("x"))],
  ])("never copies upstream detail into the %s body", (_name, error) => {
    expect(JSON.stringify(restErrorResponse(error)?.body)).not.toContain(
      SENTINEL
    );
  });
});

describe("restErrorResponse — tRPC errors", () => {
  it("keeps tRPC's status and code with the static phrase", () => {
    const error = new TRPCError({ code: "UNAUTHORIZED", message: SENTINEL });

    expect(restErrorResponse(error)).toEqual({
      status: 401,
      body: { error: { code: "UNAUTHORIZED", message: "Unauthorized" } },
      shouldLog: false,
    });
  });

  it("passes a public reason tag through with its public message", () => {
    const error = new TRPCError({
      code: "NOT_FOUND",
      message: SENTINEL,
      cause: {
        reason: "project_not_found",
        params: { project: "my-app", namespace: "edp" },
      },
    });

    expect(restErrorResponse(error)?.body).toEqual({
      error: {
        code: "NOT_FOUND",
        reason: "project_not_found",
        message: "The namespace edp has no Project my-app.",
      },
    });
  });

  it.each([
    [
      "deployment_not_found",
      SAMPLE_PARAMS.deployment_not_found,
      "The namespace edp has no Deployment my-pipe.",
    ],
    [
      "environment_not_found",
      SAMPLE_PARAMS.environment_not_found,
      "The Deployment my-pipe has no Environment dev.",
    ],
  ])("sends %s as 404 with its public message", (reason, params, message) => {
    const error = new TRPCError({
      code: "NOT_FOUND",
      message: SENTINEL,
      cause: { reason, params },
    });

    expect(restErrorResponse(error)).toMatchObject({
      status: 404,
      body: { error: { code: "NOT_FOUND", reason, message } },
    });
  });

  it.each(["fix#12", "user@fix", "_draft", "feature/ticket-1_fix.v2"])(
    "sends the Branch name %s",
    (branch) => {
      const error = new TRPCError({
        code: "NOT_FOUND",
        cause: {
          reason: "branch_not_found",
          params: { project: "my-app", branch },
        },
      });

      expect(restErrorResponse(error).body.error.message).toBe(
        `The Project my-app has no Branch ${branch}.`
      );
    }
  );

  it("sends a Branch name with a slash", () => {
    const error = new TRPCError({
      code: "NOT_FOUND",
      cause: {
        reason: "branch_not_found",
        params: { project: "my-app", branch: "feature/TICKET-1_fix.v2" },
      },
    });

    expect(restErrorResponse(error).body.error.message).toBe(
      "The Project my-app has no Branch feature/TICKET-1_fix.v2."
    );
  });

  it.each([
    ["a control character", "a\nb"],
    ["a URL", "https://10.96.0.1:443/apis"],
    ["an error text", "connect ECONNREFUSED 10.96.0.1:443"],
    ["a JSON body", '{"kind":"Status","message":"x"}'],
  ])("sends the status phrase, not a name with %s", (_name, branch) => {
    const error = new TRPCError({
      code: "NOT_FOUND",
      cause: {
        reason: "branch_not_found",
        params: { project: "my-app", branch },
      },
    });

    expect(restErrorResponse(error).body.error).toEqual({
      code: "NOT_FOUND",
      reason: "branch_not_found",
      message: "Not Found",
    });
  });

  it.each([
    ["a field", { field: "https://10.96.0.1", rule: "is required" }],
    ["a rule", { field: "branch", rule: 'failed: {"host":"10.96.0.1"}' }],
  ])(
    "sends the status phrase for invalid_input with an unsafe %s",
    (_name, invalid) => {
      const error = new TRPCError({
        code: "BAD_REQUEST",
        cause: {
          reason: "invalid_input",
          params: { fields: [invalid], more: 0 },
        },
      });

      expect(restErrorResponse(error).body.error.message).toBe("Bad Request");
    }
  );

  it.each([
    ["no parameters", undefined],
    ["a missing parameter", { project: "my-app" }],
    [
      "an unknown parameter",
      { project: "my-app", namespace: "edp", x: SENTINEL },
    ],
    ["a parameter that is not a string", { project: 42, namespace: "edp" }],
  ])("keeps the tag and sends the status phrase for %s", (_name, params) => {
    const error = new TRPCError({
      code: "NOT_FOUND",
      message: SENTINEL,
      cause: { reason: "project_not_found", params },
    });

    expect(restErrorResponse(error).body.error).toEqual({
      code: "NOT_FOUND",
      reason: "project_not_found",
      message: "Not Found",
    });
  });

  it("ignores a non-string cause.reason", () => {
    const error = new TRPCError({
      code: "NOT_FOUND",
      message: SENTINEL,
      cause: { reason: 42 },
    });

    expect(restErrorResponse(error)?.body.error).not.toHaveProperty("reason");
  });

  it("keeps a reason tag on INTERNAL_SERVER_ERROR", () => {
    const error = new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      cause: { reason: "list_truncated", params: SAMPLE_PARAMS.list_truncated },
    });

    expect(restErrorResponse(error).body.error).toEqual({
      code: "INTERNAL_SERVER_ERROR",
      reason: "list_truncated",
      message:
        "The Kubernetes API returned a part of the CodebaseBranch list in the namespace edp. Call again.",
    });
  });

  it("maps a plain Error wrapped by tRPC to 500", () => {
    expect(restErrorResponse(wrapped(new Error(SENTINEL)))).toEqual({
      status: 500,
      body: {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal Server Error",
        },
      },
      shouldLog: true,
    });
  });

  it.each(REST_ERROR_REASONS)(
    "keeps the public reason %s with a message that is not the status phrase",
    (reason) => {
      const error = new TRPCError({
        code: "BAD_REQUEST",
        message: SENTINEL,
        cause: { source: "validation", reason, params: SAMPLE_PARAMS[reason] },
      });

      const { body } = restErrorResponse(error);

      expect(body.error.reason).toBe(reason);
      expect(body.error.message).not.toBe("Bad Request");
      expect(body.error.message).not.toContain(SENTINEL);
      expect(body.error.message).toMatch(/\.$/);
    }
  );

  it.each([
    "UNAUTHORIZED",
    "FORBIDDEN",
    "NOT_FOUND",
    "TOO_MANY_REQUESTS",
  ] as const)("sends the status phrase for %s with no tag", (code) => {
    const { status, body } = restErrorResponse(
      new TRPCError({ code, message: SENTINEL })
    );

    expect(body.error).toEqual({ code, message: STATUS_CODES[status] });
  });

  it.each([
    ["a plain cause", { reason: SENTINEL }],
    [
      "a K8s ApiException-shaped cause",
      {
        kind: "Status",
        status: "Failure",
        message: SENTINEL,
        reason: SENTINEL,
        code: 404,
        source: "k8s",
      },
    ],
    [
      "an upstream-response-shaped cause",
      {
        source: "k8s",
        statusCode: 404,
        statusText: SENTINEL,
        responseBody: `{"reason":"${SENTINEL}"}`,
        reason: SENTINEL,
      },
    ],
    ["a K8s StatusReason", { source: "k8s", reason: "NotFound" }],
    [
      "a tag of contract version 1",
      {
        source: "validation",
        reason: "codebase_not_found",
        params: { project: "my-app", namespace: "edp" },
      },
    ],
  ])("drops a reason outside the public list from %s", (_name, cause) => {
    for (const code of ["NOT_FOUND", "INTERNAL_SERVER_ERROR"] as const) {
      const body = restErrorResponse(
        new TRPCError({ code, message: SENTINEL, cause })
      ).body;

      expect(body.error).not.toHaveProperty("reason");
      expect(JSON.stringify(body)).not.toContain(SENTINEL);
    }
  });

  it("maps an unknown tRPC code to a static 500", () => {
    const error = new TRPCError({ code: "NOT_FOUND", message: SENTINEL });
    Object.defineProperty(error, "code", { value: SENTINEL });

    expect(restErrorResponse(error)).toEqual({
      status: 500,
      body: {
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal Server Error",
        },
      },
      shouldLog: true,
    });
  });
});

describe("restErrorResponse — input schema failures", () => {
  it("tags a ZodError cause invalid_input and names the field and its rule", () => {
    const { status, body } = restErrorResponse(
      inputError([
        {
          code: "too_big",
          path: ["lines"],
          maximum: 1000,
          inclusive: true,
          origin: "number",
          message: SENTINEL,
        },
      ])
    );

    expect(status).toBe(400);
    expect(body.error).toEqual({
      code: "BAD_REQUEST",
      reason: "invalid_input",
      message: "The input is not valid. `lines` must be 1000 or less.",
    });
  });

  it.each([
    [
      { code: "too_small", minimum: 1, inclusive: true, origin: "number" },
      "must be 1 or more",
    ],
    [
      { code: "too_small", minimum: 0, inclusive: false, origin: "number" },
      "must be more than 0",
    ],
    [
      { code: "too_big", maximum: 200, inclusive: true, origin: "string" },
      "must have 200 or fewer characters",
    ],
    [
      { code: "too_big", maximum: 50, inclusive: true, origin: "array" },
      "must have 50 or fewer items",
    ],
    [
      {
        code: "too_small",
        minimum: 5,
        inclusive: true,
        exact: true,
        origin: "string",
      },
      "must have exactly 5 characters",
    ],
    [
      { code: "too_big", maximum: 1e21, inclusive: true, origin: "number" },
      "must be 1e+21 or less",
    ],
    [{ ...MISSING_STRING, path: ["f"] }, "is required"],
    [{ ...MISSING_UNKNOWN, path: ["f"] }, "is required"],
    [{ code: "invalid_type", expected: "int" }, "must be an integer"],
    [
      {
        code: "invalid_value",
        values: ["Build", "Review"],
      },
      "must be one of: Build, Review",
    ],
    [
      { code: "invalid_format", format: "regex" },
      "has a format that is not valid",
    ],
    [{ code: "custom", message: SENTINEL }, "has a value that is not valid"],
  ])("states the rule of %j", (issue, rule) => {
    const { body } = restErrorResponse(
      inputError([{ path: ["f"], message: SENTINEL, ...issue }])
    );

    expect(body.error.message).toBe(`The input is not valid. \`f\` ${rule}.`);
  });

  it("names 5 fields maximum, one rule for each field, and counts the others", () => {
    const { body } = restErrorResponse(
      inputError([
        { ...MISSING_STRING, path: ["a"] },
        {
          code: "too_small",
          path: ["a"],
          minimum: 1,
          inclusive: true,
          origin: "string",
        },
        { ...MISSING_STRING, path: ["b"] },
        { code: "unrecognized_keys", path: [], keys: ["c", "d"] },
        {
          code: "invalid_type",
          path: ["e", 0],
          expected: "string",
        },
        { ...MISSING_STRING, path: ["f"] },
        { ...MISSING_STRING, path: ["g"] },
      ])
    );

    expect(body.error.message).toBe(
      "The input is not valid. `a` is required. `b` is required. `c` is not a known field. " +
        "`d` is not a known field. `e.0` must be a string. 2 more fields are not valid."
    );
  });

  it("does not copy a request key with unsafe text into the message", () => {
    const { body } = restErrorResponse(
      inputError([
        { code: "unrecognized_keys", path: [], keys: [`x\n${SENTINEL}`] },
      ])
    );

    expect(body.error.message).toBe(
      "The input is not valid. `?` is not a known field."
    );
  });

  it("names the whole input for an issue with no path", () => {
    const { body } = restErrorResponse(
      inputError([
        {
          code: "invalid_type",
          path: [],
          expected: "object",
        },
      ])
    );

    expect(body.error.message).toBe(
      "The input is not valid. `input` must be an object."
    );
  });
});

describe("restErrorResponse — unmapped input", () => {
  it.each([new Error(SENTINEL), undefined, null, SENTINEL, { reason: "x" }])(
    "answers a static 500 for %j",
    (input) => {
      expect(restErrorResponse(input)).toEqual({
        status: 500,
        body: {
          error: {
            code: "INTERNAL_SERVER_ERROR",
            message: "Internal Server Error",
          },
        },
        shouldLog: true,
      });
    }
  );
});

describe("sendRestError", () => {
  function stubs() {
    const res = {
      status: vi.fn().mockReturnThis(),
      send: vi.fn().mockReturnThis(),
    };
    const req = { log: { error: vi.fn(), warn: vi.fn() } };
    return {
      res,
      req,
      call: (error: unknown) =>
        sendRestError(
          error,
          req as unknown as FastifyRequest,
          res as unknown as FastifyReply
        ),
    };
  }

  it("sends the mapped envelope, returns the reply and logs upstream failures", () => {
    const { res, req, call } = stubs();
    const error = wrapped(statusError(500));

    expect(call(error)).toBe(res);
    expect(res.status).toHaveBeenCalledWith(502);
    expect(res.send).toHaveBeenCalledWith({
      error: { code: "BAD_GATEWAY", message: "Bad Gateway" },
    });
    expect(req.log.error).toHaveBeenCalledWith(
      expect.objectContaining({ err: error }),
      "request failed"
    );
  });

  it.each([
    ["a plain Error", new Error("boom")],
    ["a wrapped Error", wrapped(new Error("boom"))],
    [
      "a bare INTERNAL_SERVER_ERROR",
      new TRPCError({ code: "INTERNAL_SERVER_ERROR" }),
    ],
  ])("sends a static 500 and logs %s", (_name, error) => {
    const { res, req, call } = stubs();

    call(error);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(req.log.error).toHaveBeenCalledWith(
      expect.objectContaining({ err: error }),
      "request failed"
    );
  });

  it("does not log tRPC client errors", () => {
    const { res, req, call } = stubs();

    call(new TRPCError({ code: "NOT_FOUND" }));

    expect(res.status).toHaveBeenCalledWith(404);
    expect(req.log.error).not.toHaveBeenCalled();
  });

  it("does not log a not-configured integration", () => {
    const { res, req, call } = stubs();

    call(wrapped(new HttpNotConfiguredError("SonarQube")));

    expect(res.status).toHaveBeenCalledWith(503);
    expect(req.log.error).not.toHaveBeenCalled();
  });

  it("warns about an unregistered reason and leaves it out of the body", () => {
    const { res, req, call } = stubs();

    call(
      new TRPCError({
        code: "CONFLICT",
        cause: { source: "validation", reason: "new_tag" },
      })
    );

    expect(res.send).toHaveBeenCalledWith({
      error: { code: "CONFLICT", message: "Conflict" },
    });
    expect(req.log.warn).toHaveBeenCalledWith(
      { reason: "new_tag" },
      expect.any(String)
    );
  });

  it("warns when the parameters do not match the tag and sends the status phrase", () => {
    const { res, req, call } = stubs();

    call(
      new TRPCError({
        code: "CONFLICT",
        cause: { reason: "build_in_progress", params: { namespace: "edp" } },
      })
    );

    expect(res.send).toHaveBeenCalledWith({
      error: {
        code: "CONFLICT",
        reason: "build_in_progress",
        message: "Conflict",
      },
    });
    expect(req.log.warn).toHaveBeenCalledWith(
      { reason: "build_in_progress" },
      expect.any(String)
    );
  });

  it.each([
    [
      "a public reason",
      { reason: "build_in_progress", params: SAMPLE_PARAMS.build_in_progress },
    ],
    ["a non-string reason", { reason: 42 }],
    ["no reason", { source: "k8s" }],
  ])("does not warn for %s", (_name, cause) => {
    const { req, call } = stubs();

    call(new TRPCError({ code: "CONFLICT", cause }));

    expect(req.log.warn).not.toHaveBeenCalled();
  });
});
