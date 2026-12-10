import Fastify from "fastify";
import { Readable } from "node:stream";
import { describe, expect, it } from "vitest";
import { registerNoStore } from "./noStore";

const app = () => {
  const fastify = Fastify();
  fastify.register(async (scope) => {
    registerNoStore(scope);
    scope.get("/api/json", async () => ({ token: "t" }));
    scope.get("/api/stream", (_req, reply) =>
      reply.send(Readable.from(['{"token":"t"}\n']))
    );
  });
  fastify.get("/static", async () => "asset");
  return fastify;
};

describe("registerNoStore", () => {
  it("marks a JSON answer of the scope no-store", async () => {
    const res = await app().inject({ method: "GET", url: "/api/json" });

    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("marks a streamed answer of the scope no-store", async () => {
    const res = await app().inject({ method: "GET", url: "/api/stream" });

    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toBe('{"token":"t"}\n');
  });

  it("leaves a route outside the scope alone", async () => {
    const res = await app().inject({ method: "GET", url: "/static" });

    expect(res.headers["cache-control"]).toBeUndefined();
  });
});
