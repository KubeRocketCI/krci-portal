import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { initTRPC, TRPCError } from "@trpc/server";
import type { OpenApiMeta } from "trpc-to-openapi";
import { z } from "zod";
import { registerProcedureRoute } from "./procedureRoute.js";

const t = initTRPC.meta<OpenApiMeta & { successStatus?: number }>().create();

const testRouter = t.router({
  widgets: t.router({
    get: t.procedure
      .meta({ openapi: { method: "GET", path: "/v1/widgets/{name}" } })
      .input(
        z.object({
          name: z.string(),
          limit: z.number().int().min(1).optional(),
          archived: z.boolean().optional(),
          tags: z.array(z.string()).optional(),
          cursor: z.string().optional(),
        })
      )
      .query(({ input }) => input),
    create: t.procedure
      .meta({ openapi: { method: "POST", path: "/v1/widgets/{namespace}" } })
      .input(
        z.object({ namespace: z.string(), name: z.string(), count: z.number() })
      )
      .mutation(({ input }) => input),
    busy: t.procedure
      .meta({ openapi: { method: "GET", path: "/v1/widgets-busy" } })
      .input(z.void())
      .query(() => {
        throw new TRPCError({
          code: "CONFLICT",
          message: "widget-7 is busy",
          cause: { reason: "build_in_progress" },
        });
      }),
  }),
  gadgets: t.router({
    create: t.procedure
      .meta({
        openapi: { method: "POST", path: "/v1/gadgets" },
        successStatus: 201,
      })
      .input(z.object({ name: z.string() }))
      .mutation(({ input }) => input),
    clash: t.procedure
      .meta({
        openapi: { method: "POST", path: "/v1/gadgets-clash" },
        successStatus: 201,
      })
      .input(z.object({ name: z.string() }))
      .mutation(() => {
        throw new TRPCError({ code: "CONFLICT", message: "gadget exists" });
      }),
  }),
  ping: t.procedure
    .meta({ openapi: { method: "GET", path: "/v1/ping" } })
    .input(z.void())
    .query(() => ({ ok: true })),
  search: t.procedure
    .meta({ openapi: { method: "GET", path: "/v1/search" } })
    .input(z.object({ term: z.string() }).optional())
    .query(({ input }) => ({ input: input ?? "none" })),
  internal: t.procedure.query(() => "no route"),
});

const buildCaller = async () => testRouter.createCaller({});

let app: FastifyInstance;

beforeAll(async () => {
  app = Fastify({ logger: false });
  for (const path of [
    "widgets.get",
    "widgets.create",
    "widgets.busy",
    "gadgets.create",
    "gadgets.clash",
    "ping",
    "search",
  ] as const) {
    registerProcedureRoute(app, { router: testRouter, path, buildCaller });
  }
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe("registerProcedureRoute", () => {
  it("registers the route at the method and path of meta.openapi", async () => {
    const res = await app.inject({ method: "GET", url: "/rest/v1/widgets/w1" });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ name: "w1" });
    expect(app.hasRoute({ method: "GET", url: "/rest/v1/widgets/:name" })).toBe(
      true
    );
  });

  it("answers a route with a successStatus in its meta with that status, and other routes with 200", async () => {
    const created = await app.inject({
      method: "POST",
      url: "/rest/v1/gadgets",
      payload: { name: "g1" },
    });
    const plain = await app.inject({
      method: "POST",
      url: "/rest/v1/widgets/w1",
      payload: { name: "n", count: 1 },
    });

    expect(created.statusCode).toBe(201);
    expect(created.json()).toEqual({ name: "g1" });
    expect(plain.statusCode).toBe(200);
  });

  it("keeps the error status of a route with a successStatus", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/gadgets-clash",
      payload: { name: "g1" },
    });

    expect(res.statusCode).toBe(409);
  });

  it("converts query values to the types of the input schema and drops empty values", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/widgets/w1?limit=5&archived=false&tags=a&cursor=",
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      name: "w1",
      limit: 5,
      archived: false,
      tags: ["a"],
    });
  });

  it("keeps a repeated query value as an array", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/widgets/w1?tags=a&tags=b",
    });

    expect(res.json()).toEqual({ name: "w1", tags: ["a", "b"] });
  });

  it.each([
    [
      "a number value that is not a number",
      "limit=5x",
      "`limit` must be a number",
    ],
    [
      "a boolean value that is not true or false",
      "archived=yes",
      "`archived` must be a boolean",
    ],
    ["a repeated single value", "limit=1&limit=2", "`limit` must be a number"],
  ])("answers 400 invalid_input for %s", async (_, query, rule) => {
    const res = await app.inject({
      method: "GET",
      url: `/rest/v1/widgets/w1?${query}`,
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({
      error: {
        code: "BAD_REQUEST",
        reason: "invalid_input",
        message: `The input is not valid. ${rule}.`,
      },
    });
  });

  it("drops query keys of Object.prototype like any other unknown key", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/widgets/w1?constructor=x&toString=y&__proto__=z&limit=2",
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ name: "w1", limit: 2 });
  });

  it("gives an optional input object no input when the query is empty", async () => {
    const res = await app.inject({ method: "GET", url: "/rest/v1/search" });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ input: "none" });
  });

  it("gives an optional input object the query when it has values", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/search?term=a",
    });

    expect(res.json()).toEqual({ input: { term: "a" } });
  });

  it("merges the path parameters into the JSON body", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/widgets/edp",
      payload: { name: "w1", count: 2 },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ namespace: "edp", name: "w1", count: 2 });
  });

  it("gives a procedure with no input no input, also with a query", async () => {
    const res = await app.inject({ method: "GET", url: "/rest/v1/ping?x=1" });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it("sends a procedure error as the REST envelope with its reason, without the message", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/rest/v1/widgets-busy",
    });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({
      error: {
        code: "CONFLICT",
        reason: "build_in_progress",
        message: "Conflict",
      },
    });
  });

  it("refuses a procedure that has no meta.openapi", () => {
    const other = Fastify({ logger: false });

    expect(() =>
      registerProcedureRoute(other, {
        router: testRouter,
        path: "internal",
        buildCaller,
      })
    ).toThrow("internal");
  });
});
