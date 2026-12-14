import { pathToFileURL } from "node:url";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fromMonorepoRoot } from "@/paths";
import { readCommittedDocument } from "./__fixtures__/committedDocument.js";
import { createRegisterOpenApiOptions } from "./__fixtures__/registerOpenApiOptions.js";

// The shared copy that packages/trpc/dist loads; `@my-project/shared` in this app maps to packages/shared/dist.
const TRPC_SHARED_ENTRY = fromMonorepoRoot(
  "packages",
  "trpc",
  "node_modules",
  "@my-project",
  "shared",
  "dist",
  "index.js"
);

await import(pathToFileURL(TRPC_SHARED_ENTRY).href);
const { registerOpenApi } = await import("./openapi.js");

let app: FastifyInstance;

beforeAll(async () => {
  app = Fastify({ logger: false });
  registerOpenApi(app, createRegisterOpenApiOptions());
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe("GET /rest/v1/openapi.json after the shared package loads first", () => {
  it("serves the committed document plus the internal events route", async () => {
    const committed = readCommittedDocument() as ReturnType<
      typeof readCommittedDocument
    > & {
      components: { securitySchemes: Record<string, unknown> };
    };

    const response = await app.inject({
      method: "GET",
      url: "/rest/v1/openapi.json",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      ...committed,
      paths: {
        ...committed.paths,
        "/v1/internal/events": expect.any(Object),
      },
      components: {
        ...committed.components,
        securitySchemes: {
          ...committed.components.securitySchemes,
          internalEventsToken: expect.any(Object),
        },
      },
    });
  });
});
