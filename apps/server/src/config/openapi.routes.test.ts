import fs from "fs";
import os from "os";
import path from "path";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { OPENAPI_DOCUMENT_OPTIONS } from "@my-project/trpc";
import { readCommittedDocument } from "./__fixtures__/committedDocument.js";
import { createRegisterOpenApiOptions } from "./__fixtures__/registerOpenApiOptions.js";
import { registerClientApp } from "./clientApp.js";
import { registerInternalEventsRoute } from "./internalEvents.js";
import { registerOpenApi } from "./openapi.js";

const INDEX_HTML = "<!doctype html><html><body>portal</body></html>";

const NOT_FOUND_ENVELOPE = {
  error: { code: "NOT_FOUND", message: "Not Found" },
};

/** Operation keys of an OpenAPI 3.0 Path Item, as HTTP methods. */
const OPERATION_METHODS = [
  "GET",
  "PUT",
  "POST",
  "DELETE",
  "OPTIONS",
  "HEAD",
  "PATCH",
  "TRACE",
] as const;

interface OpenApiDocument {
  paths: Record<string, Record<string, unknown>>;
}

const RESULT_UID = "6c1f2b8e-3d4a-4f5b-9c6d-7e8f9a0b1c2d";

const REST_V1_PREFIX = "/rest/v1/";

const ROUTES_OUTSIDE_CONTRACT: Record<string, string> = {
  "POST /rest/v1/internal/events":
    "Ingestion for the in-cluster Argo Events Sensor with a shared-secret header; no API client calls it.",
  "GET /rest/v1/openapi.json":
    "Serves the document itself, in development only.",
};

/** ADR 0007: the exception to registration with `registerProcedureRoute`. */
const ROUTES_REGISTERED_BY_HAND: Record<string, string> = {
  "POST /rest/v1/resources/get":
    "The CLI commands env projects, env pods, env events, project versions and project deployments read through it; no noun route serves that data yet.",
  "POST /rest/v1/resources/list":
    "The CLI commands env projects, env pods, env events, project versions and project deployments read through it; no noun route serves that data yet.",
};

/** True while a `registerProcedureRoute` call runs; Fastify calls the `onRoute` hook synchronously. */
let insideProcedureRoute = false;

vi.mock("./procedureRoute.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("./procedureRoute.js")>();
  return {
    ...original,
    registerProcedureRoute: ((...args) => {
      insideProcedureRoute = true;
      try {
        original.registerProcedureRoute(...args);
      } finally {
        insideProcedureRoute = false;
      }
    }) as typeof original.registerProcedureRoute,
  };
});

/** The route groups `production/index.ts` registers. */
function buildApp(
  clientRoot: string,
  routes: string[] = [],
  routesByHand: string[] = []
): FastifyInstance {
  const app = Fastify({ logger: false });
  const options = createRegisterOpenApiOptions();

  app.addHook("onRoute", (route) => {
    if (!route.url.startsWith(REST_V1_PREFIX)) return;
    const methods = Array.isArray(route.method) ? route.method : [route.method];
    for (const method of methods) {
      routes.push(`${method} ${route.url}`);
      if (!insideProcedureRoute) routesByHand.push(`${method} ${route.url}`);
    }
  });

  registerClientApp(app, { root: clientRoot, apiPrefix: "/api" });
  registerInternalEventsRoute(app, {
    notificationsStore: options.notificationsStore,
  });
  registerOpenApi(app, options);

  return app;
}

function documentOperations(document: OpenApiDocument): string[] {
  return Object.entries(document.paths).flatMap(([documentPath, pathItem]) => {
    const url =
      OPENAPI_DOCUMENT_OPTIONS.baseUrl +
      documentPath.replace(/\{(\w+)\}/g, ":$1");
    return OPERATION_METHODS.filter(
      (method) => pathItem[method.toLowerCase()] !== undefined
    ).map((method) => `${method} ${url}`);
  });
}

/** `METHOD /rest/...` of every operation of the document that no route serves. */
function unservedOperations(
  app: FastifyInstance,
  document: OpenApiDocument
): string[] {
  return documentOperations(document).filter((operation) => {
    const [method, url] = operation.split(" ");
    return !app.hasRoute({ method, url });
  });
}

let clientRoot: string;
let app: FastifyInstance;
let registeredRoutes: string[];
let routesRegisteredByHand: string[];

beforeAll(async () => {
  clientRoot = fs.mkdtempSync(path.join(os.tmpdir(), "client-dist-"));
  fs.writeFileSync(path.join(clientRoot, "index.html"), INDEX_HTML);
  const routes: string[] = [];
  const routesByHand: string[] = [];
  app = buildApp(clientRoot, routes, routesByHand);
  await app.ready();
  // Fastify adds a HEAD route for each GET route.
  registeredRoutes = routes.filter((route) => !route.startsWith("HEAD "));
  routesRegisteredByHand = routesByHand.filter(
    (route) => !route.startsWith("HEAD ")
  );
});

afterAll(async () => {
  await app.close();
  fs.rmSync(clientRoot, { recursive: true, force: true });
});

describe("REST routes of the OpenAPI document", () => {
  it("serves every operation of the document the server publishes", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/openapi.json",
    });

    expect(res.statusCode).toBe(200);
    expect(unservedOperations(app, res.json<OpenApiDocument>())).toEqual([]);
  });

  it("serves every operation of packages/trpc/api/openapi.json", () => {
    expect(unservedOperations(app, readCommittedDocument())).toEqual([]);
  });

  it("documents every route under /rest/v1/ in packages/trpc/api/openapi.json", () => {
    const documented = new Set(documentOperations(readCommittedDocument()));
    const undocumented = registeredRoutes.filter(
      (route) => !documented.has(route) && !(route in ROUTES_OUTSIDE_CONTRACT)
    );

    expect(undocumented).toEqual([]);
  });

  it("lists only registered routes as outside the contract", () => {
    expect(
      Object.keys(ROUTES_OUTSIDE_CONTRACT).filter(
        (route) => !registeredRoutes.includes(route)
      )
    ).toEqual([]);
  });

  it("registers each route of the contract with registerProcedureRoute, except the listed routes", () => {
    const byHand = routesRegisteredByHand.filter(
      (route) => !(route in ROUTES_OUTSIDE_CONTRACT)
    );

    expect([...byHand].sort()).toEqual(
      Object.keys(ROUTES_REGISTERED_BY_HAND).sort()
    );
  });

  it("has no Tekton Results path", () => {
    const paths = Object.keys(readCommittedDocument().paths);

    expect(
      paths.filter((p) => /^\/v1\/(pipeline-runs|task-runs)(\/|$)/.test(p))
    ).toEqual([]);
  });
});

describe("unknown paths under /rest/", () => {
  it.each([
    ["GET", "/rest/v1/definitely-not-a-route"],
    ["POST", "/rest/v1/definitely-not-a-route"],
    ["GET", "/rest/"],
    ["GET", "/rest/v2/pipeline-runs"],
    ["PUT", "/rest/v1/pipelineruns/stop"],
    ["DELETE", "/rest/v1/config"],
    ["GET", "/rest/v1/pipeline-runs?namespace=krci"],
    ["GET", `/rest/v1/pipeline-runs/${RESULT_UID}/logs`],
    ["GET", `/rest/v1/pipeline-runs/${RESULT_UID}/task-runs`],
    ["GET", `/rest/v1/pipeline-runs/${RESULT_UID}/custom-runs`],
    ["GET", `/rest/v1/task-runs/${RESULT_UID}/logs`],
  ] as const)(
    "%s %s answers 404 with the REST envelope",
    async (method, url) => {
      const res = await app.inject({ method, url });

      expect(res.statusCode).toBe(404);
      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.json()).toEqual(NOT_FOUND_ENVELOPE);
    }
  );

  it.each([
    ["POST", "/rest/v1/pipelineruns/start"],
    ["POST", "/rest/v1/pipelineruns/build"],
    ["POST", "/rest/v1/pipelineruns/stop"],
    ["GET", "/rest/v1/sca/get?codebase=my-app&branch=main"],
    ["GET", "/rest/v1/sca/list"],
    ["GET", "/rest/v1/sca/components?codebase=my-app&branch=main"],
    ["GET", "/rest/v1/sca/findings?codebase=my-app&branch=main"],
    ["GET", "/rest/v1/sonar/list"],
    ["GET", "/rest/v1/sonar/get?projectKey=my-app"],
    ["GET", "/rest/v1/sonar/gate?projectKey=my-app"],
    ["GET", "/rest/v1/sonar/issues?projectKey=my-app"],
  ] as const)(
    "the removed route %s %s answers 404 with the REST envelope",
    async (method, url) => {
      const res = await app.inject({ method, url });

      expect(res.statusCode).toBe(404);
      expect(res.headers["content-type"]).toContain("application/json");
      expect(res.json()).toEqual(NOT_FOUND_ENVELOPE);
    }
  );

  it.each(["/c/core/projects", "/restore"])(
    "GET %s outside /rest/ gets index.html",
    async (url) => {
      const res = await app.inject({ method: "GET", url });

      expect(res.statusCode).toBe(200);
      expect(res.body).toBe(INDEX_HTML);
    }
  );
});

describe("GET /rest/v1/openapi.json in production", () => {
  let productionApp: FastifyInstance;

  beforeAll(async () => {
    vi.stubEnv("NODE_ENV", "production");
    productionApp = buildApp(clientRoot);
    vi.unstubAllEnvs();
    await productionApp.ready();
  });

  afterAll(async () => {
    await productionApp.close();
  });

  it("answers 404 with the REST envelope, not index.html", async () => {
    const res = await productionApp.inject({
      method: "GET",
      url: "/rest/v1/openapi.json",
    });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual(NOT_FOUND_ENVELOPE);
  });
});
