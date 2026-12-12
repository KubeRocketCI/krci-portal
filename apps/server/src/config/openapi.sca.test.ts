// Integration tests for the four SCA REST routes registered by registerOpenApi:
//   GET /rest/v1/sca/list
//   GET /rest/v1/sca/get
//   GET /rest/v1/sca/components
//   GET /rest/v1/sca/findings
//
// Mocking strategy: `@my-project/trpc` is mocked at module level so that
// `createCaller` returns a stub caller whose individual procedure methods can
// be configured per-test. `createContext` is a no-op that returns an empty
// object (the stub caller never actually reads the context).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { TRPCError } from "@trpc/server";
import {
  HttpNetworkError,
  HttpNotConfiguredError,
  HttpStatusError,
  HttpTimeoutError,
} from "@my-project/trpc";
import { createRegisterOpenApiOptions } from "./__fixtures__/registerOpenApiOptions.js";
import { SCA_PAGE_SIZE_MAX_PAGES } from "./sca-helpers.js";

// ---------------------------------------------------------------------------
// Module mock — must be declared before any import that transitively imports
// the real @my-project/trpc so Vitest can hoist it correctly.
//
// `vi.hoisted` runs before the vi.mock factory (which itself is hoisted to the
// top of the file), so `stubCaller` is available when the factory closure
// executes. Without vi.hoisted the closure would see an uninitialized binding.
// ---------------------------------------------------------------------------

const stubCaller = vi.hoisted(() => ({
  dependencyTrack: {
    getProjects: vi.fn(),
    getProjectByNameAndVersion: vi.fn(),
    getProjectMetrics: vi.fn(),
    getComponents: vi.fn(),
    getFindingsByProject: vi.fn(),
  },
  k8s: {
    get: vi.fn(),
  },
  sonarqube: {
    getProject: vi.fn(),
  },
}));

vi.mock("@my-project/trpc", async (importActual) => {
  // Spread the real module so type-only re-exports (TRPCError, etc.) remain
  // available; only replace the caller factory and context creator.
  const actual = await importActual<typeof import("@my-project/trpc")>();
  return {
    ...actual,
    createContext: vi.fn().mockReturnValue({}),
    createCaller: vi.fn().mockReturnValue(stubCaller),
  };
});

// Drops queued implementations (mockResolvedValue, mockRejectedValue) so a
// stub configured in one describe block cannot answer a later test.
function resetStubCaller(): void {
  for (const group of Object.values(stubCaller)) {
    for (const fn of Object.values(group)) {
      fn.mockReset();
    }
  }
}

// Import AFTER mocks are declared so Vitest resolves the mocked module.
import { registerOpenApi } from "./openapi.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildFastify(): FastifyInstance {
  const app = Fastify({ logger: false });

  // The routes read `req.session` inside buildCaller. createContext is mocked
  // to return {} so the value is never consumed, but the property accessor must
  // not throw. Fastify's `decorateRequest` with an object getter-setter covers
  // this; `null` is not accepted by the typings, so we cast via unknown.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  app.decorateRequest("session", null as any);

  registerOpenApi(app, createRegisterOpenApiOptions());

  return app;
}

/** A minimal DependencyTrack project fixture. */
const MOCK_PROJECT = {
  uuid: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
  name: "my-service",
  version: "main",
  metrics: {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
    unassigned: 0,
    vulnerabilities: 6,
    components: 42,
  },
};

/** What `dependencyTrack.getProjectByNameAndVersion` throws when no project matches. */
const NO_DEPENDENCY_TRACK_PROJECT = new TRPCError({
  code: "NOT_FOUND",
  message: "project my-service (version: main) not found",
});

/** A minimal finding fixture. */
function makeFinding(severity: string, name: string, vulnId: string) {
  return {
    component: { name },
    vulnerability: { severity, vulnId, description: "desc" },
    analysis: { isSuppressed: false },
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("GET /rest/v1/sca/list", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    vi.clearAllMocks();
    resetStubCaller();
    app = buildFastify();
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it("happy path — returns items and totalCount from caller", async () => {
    stubCaller.dependencyTrack.getProjects.mockResolvedValue({
      projects: [MOCK_PROJECT],
      totalCount: 1,
    });

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/list",
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{ items: unknown[]; totalCount: number }>();
    expect(body.items).toHaveLength(1);
    expect(body.totalCount).toBe(1);
    expect(body.items[0]).toMatchObject({ uuid: MOCK_PROJECT.uuid });
  });

  it("returns 400 when pageNumber is not a positive integer", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/list?pageNumber=abc",
    });

    expect(res.statusCode).toBe(400);
    const body = res.json<{ error: string }>();
    expect(body.error).toMatch(/pageNumber/);
  });
});

describe("GET /rest/v1/sca/get", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    vi.clearAllMocks();
    resetStubCaller();
    app = buildFastify();
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it("happy path — returns project and latest metrics snapshot", async () => {
    // k8s.get resolves branch from codebase CR
    stubCaller.k8s.get.mockResolvedValue({
      spec: { defaultBranch: "main" },
    });
    stubCaller.dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(
      MOCK_PROJECT
    );
    stubCaller.dependencyTrack.getProjectMetrics.mockResolvedValue([
      { critical: 0, high: 0 },
      { critical: 1, high: 2 },
    ]);

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/get?codebase=my-service",
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{
      status: string;
      project: { uuid: string };
      metrics: unknown;
    }>();
    expect(body.status).toBe("OK");
    expect(body.project.uuid).toBe(MOCK_PROJECT.uuid);
    // latestMetricsSnapshot returns the last element of the series
    expect(body.metrics).toEqual({ critical: 1, high: 2 });
  });

  it("returns 200 NONE when Dependency-Track has no project", async () => {
    stubCaller.dependencyTrack.getProjectByNameAndVersion.mockRejectedValue(
      NO_DEPENDENCY_TRACK_PROJECT
    );

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/get?codebase=my-service&branch=main",
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "NONE" });
    expect(stubCaller.dependencyTrack.getProjectMetrics).not.toHaveBeenCalled();
  });

  it("returns 400 when codebase query param is missing", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/get",
    });

    expect(res.statusCode).toBe(400);
    const body = res.json<{ error: string }>();
    expect(body.error).toMatch(/codebase/);
  });

  it("returns 503 when Dep-Track is not configured", async () => {
    stubCaller.dependencyTrack.getProjectByNameAndVersion.mockRejectedValue(
      new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "DEPENDENCY_TRACK_URL environment variable is not configured",
        cause: new HttpNotConfiguredError("Dependency-Track"),
      })
    );

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/get?codebase=my-service&branch=main",
    });

    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: "Dependency-Track integration is not configured",
      },
    });
  });

  it("returns 404 when codebase CR does not exist", async () => {
    stubCaller.k8s.get.mockRejectedValue(
      new TRPCError({ code: "NOT_FOUND", message: "not found" })
    );

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/get?codebase=missing-svc",
    });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({
      reason: "project_not_found",
      message: "Codebase 'missing-svc' not found",
    });
  });
});

// Planted in every upstream-derived field of the stubbed errors. Must never
// appear in a response body.
const SENTINEL = "SENTINEL-LEAK";

/** Mirrors tRPC wrapping a thrown non-TRPCError inside a procedure. */
function wrappedByTrpc(cause: unknown): TRPCError {
  return new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: SENTINEL,
    cause,
  });
}

describe("GET /rest/v1/sca/get — upstream failures", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    vi.clearAllMocks();
    resetStubCaller();
    app = buildFastify();
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  async function getWithFailure(error: unknown) {
    stubCaller.dependencyTrack.getProjectByNameAndVersion.mockRejectedValue(
      error
    );
    return app.inject({
      method: "GET",
      url: "/rest/v1/sca/get?codebase=my-service&branch=main",
    });
  }

  it.each([401, 403, 500])(
    "returns 502 BAD_GATEWAY on an upstream %i",
    async (status) => {
      const res = await getWithFailure(
        wrappedByTrpc(
          new HttpStatusError({
            service: "Dependency-Track",
            url: `https://${SENTINEL}/api/v1/project/lookup`,
            status,
            statusText: SENTINEL,
            body: `{"detail":"${SENTINEL}"}`,
          })
        )
      );

      expect(res.statusCode).toBe(502);
      expect(res.json()).toEqual({
        error: { code: "BAD_GATEWAY", message: "Bad Gateway" },
      });
      expect(res.body).not.toContain(SENTINEL);
    }
  );

  it("returns 503 SERVICE_UNAVAILABLE when Dep-Track is unreachable", async () => {
    const res = await getWithFailure(
      wrappedByTrpc(
        new HttpNetworkError("Dependency-Track", {
          cause: new TypeError(`fetch failed ${SENTINEL}`),
        })
      )
    );

    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({
      error: { code: "SERVICE_UNAVAILABLE", message: "Service Unavailable" },
    });
    expect(res.body).not.toContain(SENTINEL);
  });

  it("returns 504 GATEWAY_TIMEOUT when Dep-Track times out", async () => {
    const res = await getWithFailure(
      wrappedByTrpc(new HttpTimeoutError("Dependency-Track", 30_000, true))
    );

    expect(res.statusCode).toBe(504);
    expect(res.json()).toEqual({
      error: { code: "GATEWAY_TIMEOUT", message: "Gateway Timeout" },
    });
    expect(res.body).not.toContain(SENTINEL);
  });

  it("keeps 500 for a Portal defect wrapped by tRPC", async () => {
    const res = await getWithFailure(wrappedByTrpc(new Error(SENTINEL)));

    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal Server Error",
      },
    });
    expect(res.body).not.toContain(SENTINEL);
  });

  it("answers the static 500 envelope for an error that escapes tRPC entirely", async () => {
    const res = await getWithFailure(new Error(SENTINEL));

    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal Server Error",
      },
    });
    expect(res.body).not.toContain(SENTINEL);
  });
});

describe("GET /rest/v1/sonar/get — upstream failures", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    vi.clearAllMocks();
    resetStubCaller();
    app = buildFastify();
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it("returns 503 when SonarQube is not configured", async () => {
    stubCaller.sonarqube.getProject.mockRejectedValue(
      new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "SONAR_HOST_URL environment variable is not configured",
        cause: new HttpNotConfiguredError("SonarQube"),
      })
    );

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sonar/get?projectKey=my-service",
    });

    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: "SonarQube integration is not configured",
      },
    });
  });

  it("returns 502 when SonarQube answers with an error", async () => {
    stubCaller.sonarqube.getProject.mockRejectedValue(
      wrappedByTrpc(
        new HttpStatusError({
          service: "SonarQube",
          url: `https://${SENTINEL}/api/components/show`,
          status: 500,
          statusText: SENTINEL,
          body: SENTINEL,
        })
      )
    );

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sonar/get?projectKey=my-service",
    });

    expect(res.statusCode).toBe(502);
    expect(res.body).not.toContain(SENTINEL);
  });
});

describe("GET /rest/v1/sca/components", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    vi.clearAllMocks();
    resetStubCaller();
    app = buildFastify();
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it("happy path — returns component list with totalCount", async () => {
    stubCaller.k8s.get.mockResolvedValue({ spec: { defaultBranch: "main" } });
    stubCaller.dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(
      MOCK_PROJECT
    );
    stubCaller.dependencyTrack.getComponents.mockResolvedValue({
      components: [{ uuid: "comp-1", name: "lodash", version: "4.17.21" }],
      totalCount: 1,
    });

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/components?codebase=my-service&branch=main",
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{
      status: string;
      items: unknown[];
      totalCount: number;
    }>();
    expect(body.status).toBe("OK");
    expect(body.items).toHaveLength(1);
    expect(body.totalCount).toBe(1);
  });

  it("returns 400 when codebase is missing", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/components",
    });

    expect(res.statusCode).toBe(400);
    expect(res.json<{ error: string }>().error).toMatch(/codebase/);
  });

  it("returns 400 when pageNumber is invalid", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/components?codebase=my-service&pageNumber=0",
    });

    expect(res.statusCode).toBe(400);
    expect(res.json<{ error: string }>().error).toMatch(/pageNumber/);
  });

  it("returns 400 when severity is malformed", async () => {
    stubCaller.k8s.get.mockResolvedValue({ spec: { defaultBranch: "main" } });
    stubCaller.dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(
      MOCK_PROJECT
    );

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/components?codebase=my-service&severity=garbage",
    });

    expect(res.statusCode).toBe(400);
    expect(res.json<{ error: string }>().error).toMatch(
      /CRITICAL\|HIGH\|MEDIUM\|LOW\|INFO\|UNASSIGNED/
    );
  });

  it("severity absent → exactly one upstream getComponents call", async () => {
    stubCaller.k8s.get.mockResolvedValue({ spec: { defaultBranch: "main" } });
    stubCaller.dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(
      MOCK_PROJECT
    );
    stubCaller.dependencyTrack.getComponents.mockResolvedValue({
      components: [{ uuid: "c", name: "axios", version: "1.0" }],
      totalCount: 42,
    });

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/components?codebase=my-service",
    });

    expect(res.statusCode).toBe(200);
    expect(stubCaller.dependencyTrack.getComponents).toHaveBeenCalledTimes(1);
    expect(res.json<{ totalCount: number }>().totalCount).toBe(42);
  });

  it("severity filter matches across multiple upstream pages", async () => {
    stubCaller.k8s.get.mockResolvedValue({ spec: { defaultBranch: "main" } });
    stubCaller.dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(
      MOCK_PROJECT
    );

    const zeroes = { critical: 0, high: 0, medium: 0, low: 0, unassigned: 0 };
    const page0 = Array.from({ length: 100 }, (_, i) => ({
      uuid: `p0-${i}`,
      name: `pkg0-${i}`,
      version: "1.0",
      metrics: { ...zeroes, medium: 1 },
    }));
    // Match at index 17 in the second page — after the 100-row upstream page.
    const page1 = Array.from({ length: 20 }, (_, i) => ({
      uuid: `p1-${i}`,
      name: `pkg1-${i}`,
      version: "1.0",
      metrics: i === 17 ? { ...zeroes, high: 2 } : { ...zeroes, low: 1 },
    }));

    stubCaller.dependencyTrack.getComponents
      .mockResolvedValueOnce({ components: page0, totalCount: 120 })
      .mockResolvedValueOnce({ components: page1, totalCount: 120 });

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/components?codebase=my-service&severity=HIGH",
    });

    expect(res.statusCode).toBe(200);
    expect(stubCaller.dependencyTrack.getComponents).toHaveBeenCalledTimes(2);
    const body = res.json<{
      status: string;
      items: Array<{ uuid: string }>;
      totalCount: number;
    }>();
    expect(body.status).toBe("OK");
    expect(body.totalCount).toBe(1);
    expect(body.items).toHaveLength(1);
    expect(body.items[0]?.uuid).toBe("p1-17");
    expect(res.json<{ truncated: boolean }>().truncated).toBe(false);
  });

  it("severity filter with NONE project → no upstream getComponents call", async () => {
    stubCaller.k8s.get.mockResolvedValue({ spec: { defaultBranch: "main" } });
    stubCaller.dependencyTrack.getProjectByNameAndVersion.mockRejectedValue(
      NO_DEPENDENCY_TRACK_PROJECT
    );

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/components?codebase=my-service&severity=HIGH",
    });

    expect(res.statusCode).toBe(200);
    expect(stubCaller.dependencyTrack.getComponents).not.toHaveBeenCalled();
    expect(
      res.json<{
        status: string;
        items: unknown[];
        totalCount: number;
        truncated: boolean;
      }>()
    ).toEqual({ status: "NONE", items: [], totalCount: 0, truncated: false });
  });

  it("severity filter with zero matches returns empty OK payload", async () => {
    stubCaller.k8s.get.mockResolvedValue({ spec: { defaultBranch: "main" } });
    stubCaller.dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(
      MOCK_PROJECT
    );

    const zeroes = { critical: 0, high: 0, medium: 0, low: 0, unassigned: 0 };
    stubCaller.dependencyTrack.getComponents.mockResolvedValueOnce({
      components: [
        { uuid: "a", name: "a", version: "1", metrics: { ...zeroes, low: 2 } },
      ],
      totalCount: 1,
    });

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/components?codebase=my-service&severity=HIGH,CRITICAL",
    });

    expect(res.statusCode).toBe(200);
    expect(
      res.json<{
        status: string;
        items: unknown[];
        totalCount: number;
        truncated: boolean;
      }>()
    ).toEqual({ status: "OK", items: [], totalCount: 0, truncated: false });
  });

  it("safety-cap truncation surfaces on the wire — truncated: true", async () => {
    stubCaller.k8s.get.mockResolvedValue({ spec: { defaultBranch: "main" } });
    stubCaller.dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(
      MOCK_PROJECT
    );

    // Upstream always returns one HIGH component but claims 10_000 total rows.
    // The loop must exhaust SCA_PAGE_SIZE_MAX_PAGES iterations and set truncated.
    const zeroes = { critical: 0, high: 0, medium: 0, low: 0, unassigned: 0 };
    stubCaller.dependencyTrack.getComponents.mockResolvedValue({
      components: [
        {
          uuid: "high-1",
          name: "evil-pkg",
          version: "1.0",
          metrics: { ...zeroes, high: 1 },
        },
      ],
      totalCount: 10_000,
    });

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/components?codebase=my-service&severity=HIGH",
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{ truncated: boolean; items: unknown[] }>();
    expect(body.truncated).toBe(true);
    // getComponents must have been called exactly SCA_PAGE_SIZE_MAX_PAGES times.
    expect(stubCaller.dependencyTrack.getComponents).toHaveBeenCalledTimes(
      SCA_PAGE_SIZE_MAX_PAGES
    );
  });

  it("severity filter paginates AFTER filtering", async () => {
    stubCaller.k8s.get.mockResolvedValue({ spec: { defaultBranch: "main" } });
    stubCaller.dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(
      MOCK_PROJECT
    );

    const zeroes = { critical: 0, high: 0, medium: 0, low: 0, unassigned: 0 };
    // 70 matching HIGH components in one upstream batch.
    const page0 = Array.from({ length: 70 }, (_, i) => ({
      uuid: `u-${i}`,
      name: `p-${String(i).padStart(2, "0")}`,
      version: "1.0",
      metrics: { ...zeroes, high: 1 },
    }));
    stubCaller.dependencyTrack.getComponents.mockResolvedValueOnce({
      components: page0,
      totalCount: 70,
    });

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/components?codebase=my-service&severity=HIGH&pageNumber=2&pageSize=50",
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{
      items: Array<{ uuid: string }>;
      totalCount: number;
    }>();
    expect(body.totalCount).toBe(70);
    expect(body.items).toHaveLength(20); // rows 51..70
    expect(body.items[0]?.uuid).toBe("u-50");
    expect(body.items.at(-1)?.uuid).toBe("u-69");
  });
});

describe("GET /rest/v1/sca/components — request abort cancels severity loop", () => {
  // These tests need to capture req.raw from inside a live Fastify request so
  // they can emit 'close' mid-iteration and verify the loop stops. A dedicated
  // Fastify instance is used to attach an onRequest hook that exposes the raw
  // Node IncomingMessage reference.

  let app: FastifyInstance;
  let capturedRaw: import("http").IncomingMessage | null = null;

  beforeEach(async () => {
    vi.clearAllMocks();
    resetStubCaller();
    capturedRaw = null;

    app = Fastify({ logger: false });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    app.decorateRequest("session", null as any);

    // Capture req.raw before the route handler runs so the stub can emit
    // 'close' on the underlying stream to trigger req.signal abortion.
    app.addHook("onRequest", async (req) => {
      capturedRaw = req.raw;
      // Access req.signal to force Fastify to attach the AbortController listener
      // on req.raw. Without this the lazy getter never wires up the 'close' → abort.
      void req.signal;
    });

    registerOpenApi(app, createRegisterOpenApiOptions());

    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it("emitting close on req.raw after page 1 stops further getComponents calls", async () => {
    stubCaller.k8s.get.mockResolvedValue({ spec: { defaultBranch: "main" } });
    stubCaller.dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(
      MOCK_PROJECT
    );

    const zeroes = { critical: 0, high: 0, medium: 0, low: 0, unassigned: 0 };

    // On the first call: resolve normally, then emit 'close' to simulate client disconnect.
    stubCaller.dependencyTrack.getComponents.mockImplementationOnce(
      async () => {
        const result = {
          components: [
            {
              uuid: "high-1",
              name: "evil-pkg",
              version: "1.0",
              metrics: { ...zeroes, high: 1 },
            },
          ],
          totalCount: 10_000, // large enough to keep looping
        };
        // Emit 'close' synchronously after resolving so the signal is aborted
        // before the next iteration's pre-flight check fires.
        if (capturedRaw) {
          capturedRaw.emit("close");
        }
        return result;
      }
    );

    // Subsequent calls should never be reached because the loop aborts.
    stubCaller.dependencyTrack.getComponents.mockResolvedValue({
      components: [
        {
          uuid: "high-2",
          name: "another-pkg",
          version: "2.0",
          metrics: { ...zeroes, high: 1 },
        },
      ],
      totalCount: 10_000,
    });

    // The handler will reject/throw due to AbortError — Fastify maps it to a
    // non-2xx status. We only care that getComponents was called once.
    await app.inject({
      method: "GET",
      url: "/rest/v1/sca/components?codebase=my-service&severity=HIGH",
    });

    // The loop must have stopped after the first call — abort fired before page 2.
    expect(stubCaller.dependencyTrack.getComponents).toHaveBeenCalledTimes(1);
  });
});

describe("GET /rest/v1/sca/findings", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    vi.clearAllMocks();
    resetStubCaller();
    app = buildFastify();
    await app.ready();
    stubCaller.k8s.get.mockResolvedValue({ spec: { defaultBranch: "main" } });
    stubCaller.dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(
      MOCK_PROJECT
    );
  });

  afterEach(async () => {
    await app.close();
  });

  it("happy path — returns sorted findings with truncated flag", async () => {
    stubCaller.dependencyTrack.getFindingsByProject.mockResolvedValue([
      makeFinding("LOW", "axios", "CVE-2023-001"),
      makeFinding("CRITICAL", "lodash", "CVE-2022-002"),
    ]);

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/findings?codebase=my-service&branch=main",
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{
      status: string;
      items: Array<{ vulnerability: { severity: string } }>;
      truncated: boolean;
    }>();
    expect(body.status).toBe("OK");
    expect(body.truncated).toBe(false);
    // CRITICAL should be sorted first
    expect(body.items[0]?.vulnerability.severity).toBe("CRITICAL");
  });

  it("returns 200 NONE when Dependency-Track has no project", async () => {
    stubCaller.dependencyTrack.getProjectByNameAndVersion.mockRejectedValue(
      NO_DEPENDENCY_TRACK_PROJECT
    );

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/findings?codebase=my-service&branch=main",
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "NONE", items: [], truncated: false });
    expect(
      stubCaller.dependencyTrack.getFindingsByProject
    ).not.toHaveBeenCalled();
  });

  it("returns 400 when codebase is missing", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/findings",
    });

    expect(res.statusCode).toBe(400);
    expect(res.json<{ error: string }>().error).toMatch(/codebase/);
  });

  it("severity filter excludes findings outside the requested set", async () => {
    stubCaller.dependencyTrack.getFindingsByProject.mockResolvedValue([
      makeFinding("CRITICAL", "lodash", "CVE-1"),
      makeFinding("HIGH", "axios", "CVE-2"),
      makeFinding("MEDIUM", "express", "CVE-3"),
      makeFinding("LOW", "react", "CVE-4"),
    ]);

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/findings?codebase=my-service&severity=CRITICAL,HIGH",
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{
      status: string;
      items: Array<{ vulnerability: { severity: string } }>;
      truncated: boolean;
    }>();
    expect(body.status).toBe("OK");
    expect(body.truncated).toBe(false);
    expect(body.items).toHaveLength(2);
    expect(body.items.map((i) => i.vulnerability.severity).sort()).toEqual([
      "CRITICAL",
      "HIGH",
    ]);
  });

  it("severity filter cap: 1500 critical findings → 1000 returned, truncated=true", async () => {
    const huge = Array.from({ length: 1500 }, (_, i) =>
      makeFinding("CRITICAL", `pkg-${String(i).padStart(4, "0")}`, `CVE-${i}`)
    );
    stubCaller.dependencyTrack.getFindingsByProject.mockResolvedValue(huge);

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/findings?codebase=my-service&severity=CRITICAL",
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{ items: unknown[]; truncated: boolean }>();
    expect(body.items).toHaveLength(1000);
    expect(body.truncated).toBe(true);
  });

  it("severity filter under cap: 50 critical of 1500 mixed → 50 returned, truncated=false", async () => {
    const mixed = [
      ...Array.from({ length: 50 }, (_, i) =>
        makeFinding(
          "CRITICAL",
          `crit-${String(i).padStart(2, "0")}`,
          `CVE-CRIT-${i}`
        )
      ),
      ...Array.from({ length: 1450 }, (_, i) =>
        makeFinding("LOW", `low-${String(i).padStart(4, "0")}`, `CVE-LOW-${i}`)
      ),
    ];
    stubCaller.dependencyTrack.getFindingsByProject.mockResolvedValue(mixed);

    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/findings?codebase=my-service&severity=CRITICAL",
    });

    expect(res.statusCode).toBe(200);
    const body = res.json<{
      items: Array<{ vulnerability: { severity: string } }>;
      truncated: boolean;
    }>();
    expect(body.items).toHaveLength(50);
    expect(body.truncated).toBe(false);
    expect(
      body.items.every((i) => i.vulnerability.severity === "CRITICAL")
    ).toBe(true);
  });

  it("returns 400 when severity contains an unknown value", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/findings?codebase=my-service&severity=garbage",
    });

    expect(res.statusCode).toBe(400);
    expect(res.json<{ error: string }>().error).toMatch(
      /severity must be a comma-separated/
    );
  });
});
