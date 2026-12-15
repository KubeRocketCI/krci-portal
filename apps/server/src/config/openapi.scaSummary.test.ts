import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { TRPCError } from "@trpc/server";
import {
  HttpNetworkError,
  HttpNotConfiguredError,
  HttpStatusError,
  HttpTimeoutError,
} from "@my-project/trpc";
import {
  createRestTestApp,
  type RestErrorBody,
} from "./__fixtures__/restTestApp.js";

const dependencyTrack = vi.hoisted(() => ({
  getProjects: vi.fn(),
  getProjectByNameAndVersion: vi.fn(),
  getProjectMetrics: vi.fn(),
  create: vi.fn(),
}));

vi.mock(
  "@my-project/trpc/clients/dependencyTrack/index.js",
  async (actual) => ({
    ...(await actual<object>()),
    createDependencyTrackClient: () => dependencyTrack.create(),
  })
);

let app: FastifyInstance;

beforeEach(async () => {
  vi.clearAllMocks();
  dependencyTrack.getProjects.mockReset();
  dependencyTrack.getProjectByNameAndVersion.mockReset();
  dependencyTrack.getProjectMetrics.mockReset();
  dependencyTrack.create.mockReset();
  dependencyTrack.create.mockReturnValue(dependencyTrack);
  ({ app } = await createRestTestApp("warn"));
});

afterEach(async () => {
  await app.close();
});

const PROJECT = {
  uuid: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  name: "my-service",
  version: "main",
  classifier: "APPLICATION",
  active: true,
  isLatest: false,
  lastInheritedRiskScore: 12,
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

describe("GET /rest/v1/sca/projects", () => {
  function list(query = "") {
    return app.inject({ method: "GET", url: `/rest/v1/sca/projects${query}` });
  }

  it("gives the projects and the total count, with every field that Dependency-Track sends", async () => {
    dependencyTrack.getProjects.mockResolvedValue({
      projects: [PROJECT],
      totalCount: 1,
    });

    const response = await list();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [PROJECT], totalCount: 1 });
  });

  it("gives an empty list for an empty portfolio", async () => {
    dependencyTrack.getProjects.mockResolvedValue({
      projects: [],
      totalCount: 0,
    });

    const response = await list();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [], totalCount: 0 });
  });

  it("asks for the first page of 25 root, active projects when the query is empty", async () => {
    dependencyTrack.getProjects.mockResolvedValue({
      projects: [],
      totalCount: 0,
    });

    await list();

    expect(dependencyTrack.getProjects).toHaveBeenCalledWith({
      pageNumber: 0,
      pageSize: 25,
      searchTerm: undefined,
      onlyRoot: true,
      excludeInactive: true,
    });
  });

  it("counts pages from 1, lowers a page size above 100 to 100, and passes the filters", async () => {
    dependencyTrack.getProjects.mockResolvedValue({
      projects: [],
      totalCount: 0,
    });

    await list(
      "?pageNumber=3&pageSize=500&searchTerm=svc&onlyRoot=false&excludeInactive=false"
    );

    expect(dependencyTrack.getProjects).toHaveBeenCalledWith({
      pageNumber: 2,
      pageSize: 100,
      searchTerm: "svc",
      onlyRoot: false,
      excludeInactive: false,
    });
  });

  it.each([
    ["pageNumber=abc"],
    ["pageNumber=0"],
    ["pageNumber=1.5"],
    ["pageSize=0"],
    ["pageSize=-3"],
    ["onlyRoot=maybe"],
  ])("gives 400 invalid_input for ?%s", async (query) => {
    const response = await list(`?${query}`);

    expect(response.statusCode).toBe(400);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "BAD_REQUEST",
      reason: "invalid_input",
    });
    expect(dependencyTrack.getProjects).not.toHaveBeenCalled();
  });

  it("gives 401 to a request with no session and no token", async () => {
    await app.close();
    ({ app } = await createRestTestApp("warn", null));

    const response = await list();

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("answers the JSON 404 on the old path /rest/v1/sca/list", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/list",
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: { code: "NOT_FOUND", message: "Not Found" },
    });
  });
});

describe("GET /rest/v1/projects/:project/branches/:branch/sca", () => {
  function summary(project: string, branch: string) {
    return app.inject({
      method: "GET",
      url: `/rest/v1/projects/${project}/branches/${branch}/sca`,
    });
  }

  it("gives the project and the latest metrics snapshot", async () => {
    dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(PROJECT);
    dependencyTrack.getProjectMetrics.mockResolvedValue([
      { critical: 0, high: 0 },
      { critical: 1, high: 2 },
    ]);

    const response = await summary("my-service", "main");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: "OK",
      project: PROJECT,
      metrics: { critical: 1, high: 2 },
    });
    expect(dependencyTrack.getProjectByNameAndVersion).toHaveBeenCalledWith(
      "my-service",
      "main"
    );
    expect(dependencyTrack.getProjectMetrics).toHaveBeenCalledWith(
      PROJECT.uuid,
      90
    );
  });

  it("gives no metrics when the series is empty", async () => {
    dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(PROJECT);
    dependencyTrack.getProjectMetrics.mockResolvedValue([]);

    const response = await summary("my-service", "main");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "OK", project: PROJECT });
  });

  it("gives 200 NONE when Dependency-Track has no project for the Branch", async () => {
    dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(null);

    const response = await summary("my-service", "main");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "NONE" });
    expect(dependencyTrack.getProjectMetrics).not.toHaveBeenCalled();
  });

  it.each([
    ["one slash", "feature%2Flogin", "feature/login"],
    ["two slashes", "release%2F2026%2Fq4", "release/2026/q4"],
  ])(
    "takes a Git branch name with %s, each slash sent as %%2F",
    async (_label, encoded, branch) => {
      dependencyTrack.getProjectByNameAndVersion.mockResolvedValue({
        ...PROJECT,
        version: branch,
      });
      dependencyTrack.getProjectMetrics.mockResolvedValue([{ critical: 4 }]);

      const response = await summary("my-service", encoded);

      expect(response.statusCode).toBe(200);
      expect(dependencyTrack.getProjectByNameAndVersion).toHaveBeenCalledWith(
        "my-service",
        branch
      );
      expect(response.json()).toMatchObject({
        status: "OK",
        project: { version: branch },
      });
    }
  );

  it("decodes the Branch one time: %252F is a percent sign, not a slash", async () => {
    dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(null);

    await summary("my-service", "odd%252Fname");

    expect(dependencyTrack.getProjectByNameAndVersion).toHaveBeenCalledWith(
      "my-service",
      "odd%2Fname"
    );
  });

  it("gives 400 invalid_input for a Project name that is no Kubernetes name", async () => {
    const response = await summary("My_Service", "main");

    expect(response.statusCode).toBe(400);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "BAD_REQUEST",
      reason: "invalid_input",
    });
    expect(dependencyTrack.getProjectByNameAndVersion).not.toHaveBeenCalled();
  });

  it("gives 401 to a request with no session and no token", async () => {
    await app.close();
    ({ app } = await createRestTestApp("warn", null));

    const response = await summary("my-service", "main");

    expect(response.statusCode).toBe(401);
    expect(dependencyTrack.getProjectByNameAndVersion).not.toHaveBeenCalled();
  });

  it("answers the JSON 404 on the old path /rest/v1/sca/get", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/get?codebase=my-service&branch=main",
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: { code: "NOT_FOUND", message: "Not Found" },
    });
  });

  it("gives 503 with the integration text when Dependency-Track is not configured", async () => {
    dependencyTrack.create.mockImplementation(() => {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "DEPENDENCY_TRACK_URL environment variable is not configured",
        cause: new HttpNotConfiguredError("Dependency-Track"),
      });
    });

    const response = await summary("my-service", "main");

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: "Dependency-Track integration is not configured",
      },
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

describe("the SCA routes, upstream failures", () => {
  const routes = [
    {
      route: "GET /rest/v1/projects/:project/branches/:branch/sca",
      url: "/rest/v1/projects/my-service/branches/main/sca",
      fail: (error: unknown) =>
        dependencyTrack.getProjectByNameAndVersion.mockRejectedValue(error),
    },
    {
      route: "GET /rest/v1/sca/projects",
      url: "/rest/v1/sca/projects",
      fail: (error: unknown) =>
        dependencyTrack.getProjects.mockRejectedValue(error),
    },
  ];

  describe.each(routes)("$route", ({ url, fail }) => {
    async function getWithFailure(error: unknown) {
      fail(error);
      return app.inject({ method: "GET", url });
    }

    it.each([401, 403, 500])(
      "gives 502 BAD_GATEWAY on an upstream %i",
      async (status) => {
        const response = await getWithFailure(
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

        expect(response.statusCode).toBe(502);
        expect(response.json()).toEqual({
          error: { code: "BAD_GATEWAY", message: "Bad Gateway" },
        });
        expect(response.body).not.toContain(SENTINEL);
      }
    );

    it("gives 503 SERVICE_UNAVAILABLE when Dependency-Track is unreachable", async () => {
      const response = await getWithFailure(
        wrappedByTrpc(
          new HttpNetworkError("Dependency-Track", {
            cause: new TypeError(`fetch failed ${SENTINEL}`),
          })
        )
      );

      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({
        error: { code: "SERVICE_UNAVAILABLE", message: "Service Unavailable" },
      });
      expect(response.body).not.toContain(SENTINEL);
    });

    it("gives 504 GATEWAY_TIMEOUT when Dependency-Track times out", async () => {
      const response = await getWithFailure(
        wrappedByTrpc(new HttpTimeoutError("Dependency-Track", 30_000, true))
      );

      expect(response.statusCode).toBe(504);
      expect(response.json()).toEqual({
        error: { code: "GATEWAY_TIMEOUT", message: "Gateway Timeout" },
      });
      expect(response.body).not.toContain(SENTINEL);
    });

    it("keeps 500 for a Portal defect wrapped by tRPC", async () => {
      const response = await getWithFailure(wrappedByTrpc(new Error(SENTINEL)));

      expect(response.statusCode).toBe(500);
      expect(response.json()).toEqual({
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal Server Error",
        },
      });
      expect(response.body).not.toContain(SENTINEL);
    });
  });
});
