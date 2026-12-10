import fs from "fs";
import os from "os";
import path from "path";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fromMonorepoRoot } from "@/paths";
import { OPENAPI_DOCUMENT_OPTIONS } from "@my-project/trpc";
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

const REST_V1_PREFIX = "/rest/v1/";

const ROUTES_OUTSIDE_CONTRACT: Record<string, string> = {
  "POST /rest/v1/internal/events":
    "Ingestion for the in-cluster Argo Events Sensor with a shared-secret header; no API client calls it.",
  "GET /rest/v1/openapi.json":
    "Serves the document itself, in development only.",
};

/** The route groups `production/index.ts` registers. */
function buildApp(clientRoot: string, routes: string[] = []): FastifyInstance {
  const app = Fastify({ logger: false });
  const options = createRegisterOpenApiOptions();

  app.addHook("onRoute", (route) => {
    if (!route.url.startsWith(REST_V1_PREFIX)) return;
    const methods = Array.isArray(route.method) ? route.method : [route.method];
    for (const method of methods) routes.push(`${method} ${route.url}`);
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

function readCommittedDocument(): OpenApiDocument {
  return JSON.parse(
    fs.readFileSync(
      fromMonorepoRoot("packages", "trpc", "api", "openapi.json"),
      "utf8"
    )
  );
}

let clientRoot: string;
let app: FastifyInstance;
let registeredRoutes: string[];

beforeAll(async () => {
  clientRoot = fs.mkdtempSync(path.join(os.tmpdir(), "client-dist-"));
  fs.writeFileSync(path.join(clientRoot, "index.html"), INDEX_HTML);
  const routes: string[] = [];
  app = buildApp(clientRoot, routes);
  await app.ready();
  // Fastify adds a HEAD route for each GET route.
  registeredRoutes = routes.filter((route) => !route.startsWith("HEAD "));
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

  it("marks the four Tekton Results routes that the pipelineruns routes replace as deprecated", () => {
    const deprecated = Object.entries(readCommittedDocument().paths).flatMap(
      ([documentPath, pathItem]) =>
        OPERATION_METHODS.filter(
          (method) =>
            (pathItem[method.toLowerCase()] as { deprecated?: boolean })
              ?.deprecated === true
        ).map((method) => `${method} ${documentPath}`)
    );

    expect(deprecated.sort()).toEqual([
      "GET /v1/pipeline-runs",
      "GET /v1/pipeline-runs/{resultUid}/logs",
      "GET /v1/pipeline-runs/{resultUid}/task-runs",
      "GET /v1/task-runs/{resultUid}/logs",
    ]);
  });

  it("names the replacement of each deprecated route in its summary and description", () => {
    const replacements: Record<string, string> = {
      "/v1/pipeline-runs": "GET /v1/pipelineruns",
      "/v1/pipeline-runs/{resultUid}/logs": "GET /v1/pipelineruns/{name}/logs",
      "/v1/pipeline-runs/{resultUid}/task-runs": "GET /v1/pipelineruns/{name}",
      "/v1/task-runs/{resultUid}/logs": "GET /v1/pipelineruns/{name}/logs",
    };
    const paths = readCommittedDocument().paths;

    for (const [documentPath, replacement] of Object.entries(replacements)) {
      const operation = paths[documentPath]?.get as
        { summary?: string; description?: string } | undefined;
      expect(operation?.summary, documentPath).toBe(
        `Deprecated: use ${replacement}`
      );
      expect(operation?.description, documentPath).toContain(
        `\`${replacement}\``
      );
    }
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
  ] as const)(
    "%s %s answers 404 with the REST envelope",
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
