import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { TRPCError } from "@trpc/server";
import { HttpNotConfiguredError } from "@my-project/trpc";
import { DependencyTrackClient } from "@my-project/trpc/clients/dependencyTrack/index.js";
import { itMapsDependencyTrackFailures } from "./__fixtures__/dependencyTrackFailures.js";
import {
  createRestTestApp,
  logLineOf,
  type RestErrorBody,
} from "./__fixtures__/restTestApp.js";

const dependencyTrack = vi.hoisted(() => ({
  getProjectByNameAndVersion: vi.fn(),
  getComponents: vi.fn(),
  getFindingsByProject: vi.fn(),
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
let logLines: string[];
let capturedRaw: import("node:http").ServerResponse | null;

beforeEach(async () => {
  vi.clearAllMocks();
  dependencyTrack.getProjectByNameAndVersion.mockReset();
  dependencyTrack.getComponents.mockReset();
  dependencyTrack.getFindingsByProject.mockReset();
  dependencyTrack.create.mockReset();
  dependencyTrack.create.mockReturnValue(dependencyTrack);
  capturedRaw = null;
  ({ app, logLines } = await createRestTestApp("warn", undefined, {
    onRequest: (_req, reply) => {
      capturedRaw = reply.raw;
    },
  }));
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await app.close();
});

const PROJECT = {
  uuid: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  name: "my-service",
  version: "main",
};

const UPSTREAM_PAGE_SIZE = 100;
const UPSTREAM_MAX_PAGES = 50;
const FINDINGS_MAX = 1000;

const ZERO_METRICS = {
  critical: 0,
  high: 0,
  medium: 0,
  low: 0,
  unassigned: 0,
};

function makeComponent(
  uuid: string,
  metrics: Partial<typeof ZERO_METRICS> = {}
) {
  return {
    uuid,
    name: `pkg-${uuid}`,
    version: "1.0.0",
    isInternal: false,
    lastInheritedRiskScore: 0,
    metrics: { ...ZERO_METRICS, ...metrics },
  };
}

function makeFinding(severity: string, name: string, vulnId: string) {
  return {
    component: { uuid: `uuid-${name}`, name, version: "1.0.0" },
    vulnerability: { vulnId, source: "NVD", severity },
    analysis: { state: "NOT_SET", isSuppressed: false },
    attribution: { analyzerIdentity: "INTERNAL_ANALYZER", attributedOn: 1 },
    matrix: `${PROJECT.uuid}:uuid-${name}:${vulnId}`,
  };
}

const NOT_FOUND_BODY = {
  error: { code: "NOT_FOUND", message: "Not Found" },
};

describe("GET /rest/v1/projects/:project/branches/:branch/sca/components", () => {
  function components(query = "", project = "my-service", branch = "main") {
    return app.inject({
      method: "GET",
      url: `/rest/v1/projects/${project}/branches/${branch}/sca/components${query}`,
    });
  }

  beforeEach(() => {
    dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(PROJECT);
  });

  it("gives the components of the Dependency-Track project of the Branch", async () => {
    const component = makeComponent("c1");
    dependencyTrack.getComponents.mockResolvedValue({
      components: [component],
      totalCount: 42,
    });

    const response = await components();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: "OK",
      items: [component],
      totalCount: 42,
      truncated: false,
    });
    expect(dependencyTrack.getProjectByNameAndVersion).toHaveBeenCalledWith(
      "my-service",
      "main"
    );
    expect(dependencyTrack.getComponents).toHaveBeenCalledTimes(1);
    expect(dependencyTrack.getComponents).toHaveBeenCalledWith(
      PROJECT.uuid,
      {
        pageNumber: 0,
        pageSize: 25,
        onlyOutdated: undefined,
        onlyDirect: undefined,
      },
      expect.any(AbortSignal)
    );
  });

  it("keeps the fields that Dependency-Track sends beyond the documented ones", async () => {
    const component = {
      ...makeComponent("c1"),
      repositoryMeta: { latestVersion: "2.0.0" },
    };
    dependencyTrack.getComponents.mockResolvedValue({
      components: [component],
      totalCount: 1,
    });

    const response = await components();

    expect(response.json()).toMatchObject({ items: [component] });
  });

  it("counts pages from 1, lowers a page size above 100 to 100, and passes the filters", async () => {
    dependencyTrack.getComponents.mockResolvedValue({
      components: [],
      totalCount: 0,
    });

    await components(
      "?pageNumber=3&pageSize=500&onlyOutdated=true&onlyDirect=false"
    );

    expect(dependencyTrack.getComponents).toHaveBeenCalledWith(
      PROJECT.uuid,
      { pageNumber: 2, pageSize: 100, onlyOutdated: true, onlyDirect: false },
      expect.any(AbortSignal)
    );
  });

  it("gives status NONE when Dependency-Track has no project for the Branch", async () => {
    dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(null);

    const response = await components("?severity=HIGH");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: "NONE",
      items: [],
      totalCount: 0,
      truncated: false,
    });
    expect(dependencyTrack.getComponents).not.toHaveBeenCalled();
  });

  it.each([
    ["one slash", "feature%2Flogin", "feature/login"],
    ["two slashes", "release%2F2026%2Fq4", "release/2026/q4"],
  ])(
    "takes a Git branch name with %s, each slash sent as %%2F",
    async (_label, encoded, branch) => {
      dependencyTrack.getComponents.mockResolvedValue({
        components: [],
        totalCount: 0,
      });

      const response = await components("", "my-service", encoded);

      expect(response.statusCode).toBe(200);
      expect(dependencyTrack.getProjectByNameAndVersion).toHaveBeenCalledWith(
        "my-service",
        branch
      );
    }
  );

  it.each([
    ["pageNumber=0"],
    ["pageNumber=abc"],
    ["pageNumber=1.5"],
    ["pageSize=0"],
    ["pageSize=-3"],
    ["onlyOutdated=maybe"],
    ["onlyDirect=1"],
    ["severity=garbage"],
    ["severity=high,garbage"],
    ["codebase=other"],
  ])("gives 400 invalid_input for ?%s", async (query) => {
    const response = await components(`?${query}`);

    expect(response.statusCode).toBe(400);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "BAD_REQUEST",
      reason: "invalid_input",
    });
    expect(dependencyTrack.getProjectByNameAndVersion).not.toHaveBeenCalled();
  });

  it("gives 400 invalid_input for a Project name that is no Kubernetes name", async () => {
    const response = await components("", "My_Service");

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

    const response = await components();

    expect(response.statusCode).toBe(401);
    expect(dependencyTrack.getProjectByNameAndVersion).not.toHaveBeenCalled();
  });

  it("answers 404 for GET /rest/v1/sca/components", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/components?codebase=my-service&branch=main",
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual(NOT_FOUND_BODY);
  });

  describe("with a severity filter", () => {
    it("matches across several upstream pages", async () => {
      const page0 = Array.from({ length: UPSTREAM_PAGE_SIZE }, (_, i) =>
        makeComponent(`p0-${i}`, { medium: 1 })
      );
      const page1 = Array.from({ length: 20 }, (_, i) =>
        makeComponent(`p1-${i}`, i === 17 ? { high: 2 } : { low: 1 })
      );
      dependencyTrack.getComponents
        .mockResolvedValueOnce({ components: page0, totalCount: 120 })
        .mockResolvedValueOnce({ components: page1, totalCount: 120 });

      const response = await components("?severity=HIGH");

      expect(response.statusCode).toBe(200);
      expect(dependencyTrack.getComponents).toHaveBeenCalledTimes(2);
      expect(dependencyTrack.getComponents).toHaveBeenNthCalledWith(
        1,
        PROJECT.uuid,
        {
          pageNumber: 0,
          pageSize: UPSTREAM_PAGE_SIZE,
          onlyOutdated: undefined,
          onlyDirect: undefined,
        },
        expect.any(AbortSignal)
      );
      expect(dependencyTrack.getComponents).toHaveBeenNthCalledWith(
        2,
        PROJECT.uuid,
        expect.objectContaining({ pageNumber: 1 }),
        expect.any(AbortSignal)
      );
      const body = response.json<{
        status: string;
        items: Array<{ uuid: string }>;
        totalCount: number;
        truncated: boolean;
      }>();
      expect(body.status).toBe("OK");
      expect(body.totalCount).toBe(1);
      expect(body.items.map((i) => i.uuid)).toEqual(["p1-17"]);
      expect(body.truncated).toBe(false);
    });

    it("takes the severities case-insensitively, with spaces around the commas", async () => {
      dependencyTrack.getComponents.mockResolvedValueOnce({
        components: [
          makeComponent("a", { critical: 1 }),
          makeComponent("b", { low: 1 }),
        ],
        totalCount: 2,
      });

      const response = await components("?severity=critical%20,%20high");

      expect(response.statusCode).toBe(200);
      expect(
        response
          .json<{ items: Array<{ uuid: string }> }>()
          .items.map((i) => i.uuid)
      ).toEqual(["a"]);
    });

    it("gives an empty OK answer when no component matches", async () => {
      dependencyTrack.getComponents.mockResolvedValueOnce({
        components: [makeComponent("a", { low: 2 })],
        totalCount: 1,
      });

      const response = await components("?severity=HIGH,CRITICAL");

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        status: "OK",
        items: [],
        totalCount: 0,
        truncated: false,
      });
    });

    it("sets truncated when the page cap ends the scan", async () => {
      dependencyTrack.getComponents.mockResolvedValue({
        components: [makeComponent("high-1", { high: 1 })],
        totalCount: 10_000,
      });

      const response = await components("?severity=HIGH");

      expect(response.statusCode).toBe(200);
      expect(response.json<{ truncated: boolean }>().truncated).toBe(true);
      expect(dependencyTrack.getComponents).toHaveBeenCalledTimes(
        UPSTREAM_MAX_PAGES
      );
    });

    it("logs a warning with the project and the collected count when the page cap ends the scan", async () => {
      dependencyTrack.getComponents.mockResolvedValue({
        components: [makeComponent("high-1", { high: 1 })],
        totalCount: 10_000,
      });

      const response = await components("?severity=HIGH");

      const line = logLineOf(logLines, response, "page cap");
      expect(line).toBeDefined();
      expect(JSON.parse(line!)).toMatchObject({
        level: 40,
        project: "my-service",
        branch: "main",
        uuid: PROJECT.uuid,
        collected: UPSTREAM_MAX_PAGES,
      });
    });

    it("logs no warning when the scan reads every page", async () => {
      dependencyTrack.getComponents.mockResolvedValueOnce({
        components: [makeComponent("high-1", { high: 1 })],
        totalCount: 1,
      });

      const response = await components("?severity=HIGH");

      expect(logLineOf(logLines, response, "page cap")).toBeUndefined();
    });

    it("pages the filtered set, not the upstream one", async () => {
      dependencyTrack.getComponents.mockResolvedValueOnce({
        components: Array.from({ length: 70 }, (_, i) =>
          makeComponent(`u-${i}`, { high: 1 })
        ),
        totalCount: 70,
      });

      const response = await components(
        "?severity=HIGH&pageNumber=2&pageSize=50"
      );

      const body = response.json<{
        items: Array<{ uuid: string }>;
        totalCount: number;
      }>();
      expect(body.totalCount).toBe(70);
      expect(body.items).toHaveLength(20);
      expect(body.items[0]?.uuid).toBe("u-50");
      expect(body.items.at(-1)?.uuid).toBe("u-69");
    });

    it("passes the filters to every upstream page", async () => {
      dependencyTrack.getComponents.mockResolvedValueOnce({
        components: [],
        totalCount: 0,
      });

      await components("?severity=HIGH&onlyOutdated=true&onlyDirect=true");

      expect(dependencyTrack.getComponents).toHaveBeenCalledWith(
        PROJECT.uuid,
        expect.objectContaining({ onlyOutdated: true, onlyDirect: true }),
        expect.any(AbortSignal)
      );
    });

    it("stops asking Dependency-Track for pages when the client disconnects", async () => {
      dependencyTrack.getComponents.mockImplementationOnce(async () => {
        capturedRaw?.emit("close");
        return {
          components: [makeComponent("high-1", { high: 1 })],
          totalCount: 10_000,
        };
      });
      dependencyTrack.getComponents.mockResolvedValue({
        components: [makeComponent("high-2", { high: 1 })],
        totalCount: 10_000,
      });

      await expect(components("?severity=HIGH")).rejects.toThrow(
        "response destroyed before completion"
      );
      await vi.waitFor(() => expect(capturedRaw?.statusCode).toBe(499));

      expect(dependencyTrack.getComponents).toHaveBeenCalledTimes(1);
    });
  });
});

describe("GET /rest/v1/projects/:project/branches/:branch/sca/findings", () => {
  function findings(query = "", project = "my-service", branch = "main") {
    return app.inject({
      method: "GET",
      url: `/rest/v1/projects/${project}/branches/${branch}/sca/findings${query}`,
    });
  }

  beforeEach(() => {
    dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(PROJECT);
  });

  it("gives the findings, the most severe first", async () => {
    dependencyTrack.getFindingsByProject.mockResolvedValue([
      makeFinding("LOW", "axios", "CVE-2023-001"),
      makeFinding("CRITICAL", "lodash", "CVE-2022-002"),
    ]);

    const response = await findings();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: "OK",
      items: [
        makeFinding("CRITICAL", "lodash", "CVE-2022-002"),
        makeFinding("LOW", "axios", "CVE-2023-001"),
      ],
      truncated: false,
    });
    expect(dependencyTrack.getProjectByNameAndVersion).toHaveBeenCalledWith(
      "my-service",
      "main"
    );
  });

  it("reads the findings in the form that Dependency-Track sends", async () => {
    const upstream: Record<string, unknown> = {
      "/api/v1/project/lookup": PROJECT,
      [`/api/v1/finding/project/${PROJECT.uuid}`]: [
        {
          component: { uuid: "c1", name: "lodash", version: "4.17.15" },
          vulnerability: {
            vulnId: "GHSA-p6mc-m468-83gw",
            source: "GITHUB",
            severity: "HIGH",
            aliases: [{ cveId: "CVE-2020-8203" }],
          },
          analysis: { isSuppressed: false },
          attribution: { analyzerIdentity: "INTERNAL_ANALYZER" },
          matrix: `${PROJECT.uuid}:c1:v1`,
        },
      ],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string | URL) =>
        Response.json(upstream[new URL(url).pathname])
      )
    );
    dependencyTrack.create.mockReturnValue(
      new DependencyTrackClient({
        apiBaseURL: "https://dt.example.com",
        apiKey: "key",
      })
    );

    const response = await findings();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: "OK",
      items: [
        {
          vulnerability: {
            vulnId: "GHSA-p6mc-m468-83gw",
            aliases: [{ source: "NVD", vulnId: "CVE-2020-8203" }],
          },
          analysis: { state: "NOT_SET", isSuppressed: false },
        },
      ],
    });
  });

  it("orders equal severities by component name, then by vulnerability id", async () => {
    dependencyTrack.getFindingsByProject.mockResolvedValue([
      makeFinding("HIGH", "b", "CVE-1"),
      makeFinding("HIGH", "a", "CVE-2"),
      makeFinding("HIGH", "a", "CVE-1"),
    ]);

    const response = await findings();

    expect(
      response
        .json<{
          items: Array<{
            component: { name: string };
            vulnerability: { vulnId: string };
          }>;
        }>()
        .items.map((i) => `${i.component.name}|${i.vulnerability.vulnId}`)
    ).toEqual(["a|CVE-1", "a|CVE-2", "b|CVE-1"]);
  });

  it("passes suppressed and source to Dependency-Track", async () => {
    dependencyTrack.getFindingsByProject.mockResolvedValue([]);

    await findings("?suppressed=true&source=NVD");

    expect(dependencyTrack.getFindingsByProject).toHaveBeenCalledWith(
      PROJECT.uuid,
      { suppressed: true, source: "NVD" }
    );
  });

  it("gives status NONE when Dependency-Track has no project for the Branch", async () => {
    dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(null);

    const response = await findings();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      status: "NONE",
      items: [],
      truncated: false,
    });
    expect(dependencyTrack.getFindingsByProject).not.toHaveBeenCalled();
  });

  it.each([
    ["one slash", "feature%2Flogin", "feature/login"],
    ["two slashes", "release%2F2026%2Fq4", "release/2026/q4"],
  ])(
    "takes a Git branch name with %s, each slash sent as %%2F",
    async (_label, encoded, branch) => {
      dependencyTrack.getFindingsByProject.mockResolvedValue([]);

      const response = await findings("", "my-service", encoded);

      expect(response.statusCode).toBe(200);
      expect(dependencyTrack.getProjectByNameAndVersion).toHaveBeenCalledWith(
        "my-service",
        branch
      );
    }
  );

  it("keeps only the requested severities", async () => {
    dependencyTrack.getFindingsByProject.mockResolvedValue([
      makeFinding("CRITICAL", "lodash", "CVE-1"),
      makeFinding("HIGH", "axios", "CVE-2"),
      makeFinding("MEDIUM", "express", "CVE-3"),
      makeFinding("LOW", "react", "CVE-4"),
    ]);

    const response = await findings("?severity=critical,HIGH");

    const body = response.json<{
      items: Array<{ vulnerability: { severity: string } }>;
      truncated: boolean;
    }>();
    expect(body.items.map((i) => i.vulnerability.severity)).toEqual([
      "CRITICAL",
      "HIGH",
    ]);
    expect(body.truncated).toBe(false);
  });

  it("caps the answer at 1000 findings and sets truncated", async () => {
    dependencyTrack.getFindingsByProject.mockResolvedValue(
      Array.from({ length: FINDINGS_MAX + 500 }, (_, i) =>
        makeFinding("CRITICAL", `pkg-${String(i).padStart(4, "0")}`, `CVE-${i}`)
      )
    );

    const response = await findings("?severity=CRITICAL");

    const body = response.json<{ items: unknown[]; truncated: boolean }>();
    expect(body.items).toHaveLength(FINDINGS_MAX);
    expect(body.truncated).toBe(true);
  });

  it("applies the cap to the filtered set", async () => {
    dependencyTrack.getFindingsByProject.mockResolvedValue([
      ...Array.from({ length: 50 }, (_, i) =>
        makeFinding("CRITICAL", `crit-${i}`, `CVE-CRIT-${i}`)
      ),
      ...Array.from({ length: 1450 }, (_, i) =>
        makeFinding("LOW", `low-${i}`, `CVE-LOW-${i}`)
      ),
    ]);

    const response = await findings("?severity=CRITICAL");

    const body = response.json<{ items: unknown[]; truncated: boolean }>();
    expect(body.items).toHaveLength(50);
    expect(body.truncated).toBe(false);
  });

  it.each([["suppressed=maybe"], ["severity=garbage"], ["codebase=other"]])(
    "gives 400 invalid_input for ?%s",
    async (query) => {
      const response = await findings(`?${query}`);

      expect(response.statusCode).toBe(400);
      expect((response.json() as RestErrorBody).error).toMatchObject({
        code: "BAD_REQUEST",
        reason: "invalid_input",
      });
      expect(dependencyTrack.getProjectByNameAndVersion).not.toHaveBeenCalled();
    }
  );

  it("gives 401 to a request with no session and no token", async () => {
    await app.close();
    ({ app } = await createRestTestApp("warn", null));

    const response = await findings();

    expect(response.statusCode).toBe(401);
    expect(dependencyTrack.getProjectByNameAndVersion).not.toHaveBeenCalled();
  });

  it("answers 404 for GET /rest/v1/sca/findings", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/rest/v1/sca/findings?codebase=my-service&branch=main",
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual(NOT_FOUND_BODY);
  });
});

describe("the SCA components and findings routes, upstream failures", () => {
  const routes = [
    {
      route: "GET /rest/v1/projects/:project/branches/:branch/sca/components",
      url: "/rest/v1/projects/my-service/branches/main/sca/components",
      failLookup: (error: unknown) =>
        dependencyTrack.getProjectByNameAndVersion.mockRejectedValue(error),
      failData: (error: unknown) =>
        dependencyTrack.getComponents.mockRejectedValue(error),
    },
    {
      route: "GET /rest/v1/projects/:project/branches/:branch/sca/findings",
      url: "/rest/v1/projects/my-service/branches/main/sca/findings",
      failLookup: (error: unknown) =>
        dependencyTrack.getProjectByNameAndVersion.mockRejectedValue(error),
      failData: (error: unknown) =>
        dependencyTrack.getFindingsByProject.mockRejectedValue(error),
    },
  ];

  describe.each(routes)("$route", ({ url, failLookup, failData }) => {
    const failures = [
      ["the project lookup", failLookup],
      ["the data read", failData],
    ] as const;

    describe.each(failures)("on %s", (_label, fail) => {
      beforeEach(() => {
        dependencyTrack.getProjectByNameAndVersion.mockResolvedValue(PROJECT);
      });

      async function getWithFailure(error: unknown) {
        fail(error);
        return app.inject({ method: "GET", url });
      }

      itMapsDependencyTrackFailures(getWithFailure);

      it("gives 503 with the integration text when Dependency-Track is not configured", async () => {
        dependencyTrack.create.mockImplementation(() => {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message:
              "DEPENDENCY_TRACK_URL environment variable is not configured",
            cause: new HttpNotConfiguredError("Dependency-Track"),
          });
        });

        const response = await app.inject({ method: "GET", url });

        expect(response.statusCode).toBe(503);
        expect(response.json()).toEqual({
          error: {
            code: "SERVICE_UNAVAILABLE",
            message: "Dependency-Track integration is not configured",
          },
        });
      });
    });
  });
});
