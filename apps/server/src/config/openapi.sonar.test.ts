// Routes under /rest/v1/sonar/projects, called through HTTP with a faked SonarQube client.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import {
  HttpNetworkError,
  HttpNotConfiguredError,
  HttpStatusError,
  HttpTimeoutError,
} from "@my-project/trpc";
import { createRestTestApp } from "./__fixtures__/restTestApp.js";

const sonar = vi.hoisted(() => ({
  getProjects: vi.fn(),
  getBatchMeasures: vi.fn(),
  parseBatchMeasures: vi.fn(),
  getComponent: vi.fn(),
  getMeasures: vi.fn(),
  parseMeasures: vi.fn(),
  getQualityGateStatus: vi.fn(),
  getIssues: vi.fn(),
}));

vi.mock("@my-project/trpc/clients/sonarqube/index.js", () => ({
  createSonarQubeClient: () => sonar,
}));

const SENTINEL = "SENTINEL-LEAK";

/** A key with characters outside letters and digits, as SonarQube accepts them. */
const KEY = "org.team:my-service_v2";

let app: FastifyInstance;

beforeEach(async () => {
  vi.clearAllMocks();
  sonar.getMeasures.mockResolvedValue({});
  sonar.parseMeasures.mockReturnValue({});
  ({ app } = await createRestTestApp("warn"));
});

afterEach(async () => {
  await app.close();
});

function get(url: string) {
  return app.inject({ method: "GET", url });
}

describe("GET /rest/v1/sonar/projects", () => {
  it("gives the projects with their measures and the paging", async () => {
    sonar.getProjects.mockResolvedValue({
      paging: { pageIndex: 1, pageSize: 50, total: 1 },
      components: [{ key: KEY, name: "My Service", qualifier: "TRK" }],
    });
    sonar.getBatchMeasures.mockResolvedValue({});
    sonar.parseBatchMeasures.mockReturnValue({
      [KEY]: { alert_status: "OK", bugs: "3" },
    });

    const response = await get(
      "/rest/v1/sonar/projects?searchTerm=my&pageSize=50"
    );

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({
      projects: [
        {
          key: KEY,
          name: "My Service",
          qualifier: "TRK",
          measures: { alert_status: "OK", bugs: "3" },
          qualityGateStatus: "OK",
        },
      ],
      paging: { pageIndex: 1, pageSize: 50, total: 1 },
    });
    expect(sonar.getProjects).toHaveBeenCalledWith({
      page: 1,
      pageSize: 50,
      searchTerm: "my",
    });
  });

  it.each(["page=0", "page=abc", "pageSize=501"])(
    "answers 400 for the query %s",
    async (query) => {
      const response = await get(`/rest/v1/sonar/projects?${query}`);

      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({
        error: { code: "BAD_REQUEST", reason: "invalid_input" },
      });
      expect(sonar.getProjects).not.toHaveBeenCalled();
    }
  );
});

describe("GET /rest/v1/sonar/projects/:projectKey", () => {
  const component = { key: KEY, name: "My Service", qualifier: "TRK" };

  it("gives the project for a key with characters outside letters and digits", async () => {
    sonar.getComponent.mockResolvedValue({ component });
    sonar.parseMeasures.mockReturnValue({ alert_status: "ERROR" });

    const response = await get(`/rest/v1/sonar/projects/${KEY}`);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toMatchObject({
      key: KEY,
      qualityGateStatus: "ERROR",
      measures: { alert_status: "ERROR" },
    });
    expect(sonar.getComponent).toHaveBeenCalledWith(KEY, undefined);
  });

  it("decodes a percent-encoded key", async () => {
    sonar.getComponent.mockResolvedValue({ component });

    const response = await get(
      `/rest/v1/sonar/projects/${encodeURIComponent(KEY)}`
    );

    expect(response.statusCode, response.body).toBe(200);
    expect(sonar.getComponent).toHaveBeenCalledWith(KEY, undefined);
  });

  it("keeps branch and pullRequest as query fields", async () => {
    sonar.getComponent.mockResolvedValue({ component });

    await get(`/rest/v1/sonar/projects/${KEY}?branch=feat/x`);
    await get(`/rest/v1/sonar/projects/${KEY}?pullRequest=12`);

    expect(sonar.getComponent).toHaveBeenNthCalledWith(1, KEY, {
      branch: "feat/x",
      pullRequest: undefined,
    });
    expect(sonar.getComponent).toHaveBeenNthCalledWith(2, KEY, {
      branch: undefined,
      pullRequest: "12",
    });
  });

  it("answers 404 when SonarQube has no such project", async () => {
    sonar.getComponent.mockResolvedValue(null);

    const response = await get(`/rest/v1/sonar/projects/${KEY}`);

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: { code: "NOT_FOUND", message: "Not Found" },
    });
  });

  it("answers 400 when branch and pullRequest are both set", async () => {
    const response = await get(
      `/rest/v1/sonar/projects/${KEY}?branch=main&pullRequest=12`
    );

    expect(response.statusCode).toBe(400);
    expect(sonar.getComponent).not.toHaveBeenCalled();
  });
});

describe("GET /rest/v1/sonar/projects/:projectKey/quality-gate", () => {
  const status = {
    projectStatus: {
      status: "ERROR",
      conditions: [
        {
          status: "ERROR",
          metricKey: "new_coverage",
          comparator: "LT",
          errorThreshold: "80",
          actualValue: "41.5",
        },
      ],
    },
  };

  it("gives the quality gate of the project", async () => {
    sonar.getQualityGateStatus.mockResolvedValue(status);

    const response = await get(`/rest/v1/sonar/projects/${KEY}/quality-gate`);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual(status);
    expect(sonar.getQualityGateStatus).toHaveBeenCalledWith(KEY, {
      pullRequest: undefined,
      branch: undefined,
    });
  });

  it("keeps branch as a query field", async () => {
    sonar.getQualityGateStatus.mockResolvedValue(status);

    await get(`/rest/v1/sonar/projects/${KEY}/quality-gate?branch=main`);

    expect(sonar.getQualityGateStatus).toHaveBeenCalledWith(KEY, {
      pullRequest: undefined,
      branch: "main",
    });
  });

  it("answers 404 when SonarQube answers 404", async () => {
    sonar.getQualityGateStatus.mockRejectedValue(
      new HttpStatusError({
        service: "SonarQube",
        url: "https://sonar.example.com/api/qualitygates/project_status",
        status: 404,
        statusText: "Not Found",
        body: "",
      })
    );

    const response = await get(`/rest/v1/sonar/projects/${KEY}/quality-gate`);

    expect(response.statusCode).toBe(404);
  });
});

describe("GET /rest/v1/sonar/projects/:projectKey/issues", () => {
  const issues = {
    total: 1,
    p: 2,
    ps: 10,
    paging: { pageIndex: 2, pageSize: 10, total: 1 },
    issues: [
      {
        key: "AX1",
        component: `${KEY}:src/main.go`,
        project: KEY,
        rule: "go:S1000",
        message: "Fix it",
        severity: "MAJOR",
        type: "BUG",
        status: "OPEN",
        creationDate: "2026-01-01T00:00:00+0000",
      },
    ],
  };

  it("gives the issues, with the path key as the project and the other fields from the query", async () => {
    sonar.getIssues.mockResolvedValue(issues);

    const response = await get(
      `/rest/v1/sonar/projects/${KEY}/issues?types=BUG&severities=MAJOR&resolved=true&s=SEVERITY&asc=true&p=2&ps=10&branch=main`
    );

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual(issues);
    expect(sonar.getIssues).toHaveBeenCalledWith({
      projectKey: KEY,
      types: "BUG",
      severities: "MAJOR",
      resolved: "true",
      s: "SEVERITY",
      asc: "true",
      p: 2,
      ps: 10,
      branch: "main",
    });
  });

  it("applies the defaults of the old route", async () => {
    sonar.getIssues.mockResolvedValue(issues);

    await get(`/rest/v1/sonar/projects/${KEY}/issues`);

    expect(sonar.getIssues).toHaveBeenCalledWith({
      projectKey: KEY,
      resolved: "false",
      p: 1,
      ps: 25,
    });
  });

  it.each(["p=0", "ps=501", "resolved=maybe"])(
    "answers 400 for the query %s",
    async (query) => {
      const response = await get(
        `/rest/v1/sonar/projects/${KEY}/issues?${query}`
      );

      expect(response.statusCode).toBe(400);
      expect(sonar.getIssues).not.toHaveBeenCalled();
    }
  );
});

describe("errors of the sonar routes", () => {
  const routes = [
    `/rest/v1/sonar/projects`,
    `/rest/v1/sonar/projects/${KEY}`,
    `/rest/v1/sonar/projects/${KEY}/quality-gate`,
    `/rest/v1/sonar/projects/${KEY}/issues`,
  ];

  function failEverything(error: unknown) {
    for (const fn of [
      sonar.getProjects,
      sonar.getComponent,
      sonar.getQualityGateStatus,
      sonar.getIssues,
    ]) {
      fn.mockRejectedValue(error);
    }
  }

  it.each(routes)(
    "answers 503 when SonarQube is not configured: %s",
    async (url) => {
      failEverything(new HttpNotConfiguredError("SonarQube"));

      const response = await get(url);

      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({
        error: {
          code: "SERVICE_UNAVAILABLE",
          message: "SonarQube integration is not configured",
        },
      });
    }
  );

  it.each(routes)(
    "answers 502 without internal text when SonarQube answers with an error: %s",
    async (url) => {
      failEverything(
        new HttpStatusError({
          service: "SonarQube",
          url: `https://${SENTINEL}/api`,
          status: 500,
          statusText: SENTINEL,
          body: SENTINEL,
        })
      );

      const response = await get(url);

      expect(response.statusCode).toBe(502);
      expect(response.body).not.toContain(SENTINEL);
    }
  );

  it.each(routes)(
    "answers 503 when SonarQube is unreachable: %s",
    async (url) => {
      failEverything(new HttpNetworkError("SonarQube"));

      expect((await get(url)).statusCode).toBe(503);
    }
  );

  it.each(routes)("answers 504 when SonarQube times out: %s", async (url) => {
    failEverything(new HttpTimeoutError("SonarQube", 30_000, true));

    expect((await get(url)).statusCode).toBe(504);
  });

  it.each(routes)("answers 401 without a session: %s", async (url) => {
    await app.close();
    ({ app } = await createRestTestApp("warn", null));

    const response = await get(url);

    expect(response.statusCode).toBe(401);
  });
});

describe("the removed sonar routes", () => {
  it.each([
    "/rest/v1/sonar/list",
    "/rest/v1/sonar/get?projectKey=my-service",
    "/rest/v1/sonar/gate?projectKey=my-service",
    "/rest/v1/sonar/issues?projectKey=my-service",
  ])("GET %s answers the JSON 404", async (url) => {
    const response = await get(url);

    expect(response.statusCode).toBe(404);
    expect(response.headers["content-type"]).toContain("application/json");
    expect(response.json()).toEqual({
      error: { code: "NOT_FOUND", message: "Not Found" },
    });
  });
});
