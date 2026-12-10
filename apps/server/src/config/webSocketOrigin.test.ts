import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { registerWebSocketOriginCheck } from "./webSocketOrigin";

const PORTAL_URL = "https://portal.example.com";

const app = () => {
  const fastify = Fastify();
  fastify.register(async (scope) => {
    registerWebSocketOriginCheck(scope, PORTAL_URL);
    scope.get("/api/procedure", async () => ({ ok: true }));
  });
  return fastify;
};

const upgrade = (origin?: string) => ({
  method: "GET" as const,
  url: "/api/procedure",
  headers: {
    connection: "Upgrade",
    upgrade: "websocket",
    ...(origin ? { origin } : {}),
  },
});

describe("registerWebSocketOriginCheck", () => {
  it("refuses a WebSocket upgrade from another origin of the same site", async () => {
    const res = await app().inject(upgrade("https://other.example.com"));

    expect(res.statusCode).toBe(403);
    expect(res.body).not.toContain("ok");
  });

  it("accepts a WebSocket upgrade from the Portal origin", async () => {
    const res = await app().inject(upgrade("https://portal.example.com"));

    expect(res.statusCode).toBe(200);
  });

  it("refuses a WebSocket upgrade with no Origin", async () => {
    const res = await app().inject(upgrade());

    expect(res.statusCode).toBe(403);
  });

  it("refuses an origin that only shares the host name or a suffix of it", async () => {
    for (const origin of [
      "http://portal.example.com",
      "https://portal.example.com:8443",
      "https://portal.example.com.evil.io",
    ]) {
      const res = await app().inject(upgrade(origin));

      expect(res.statusCode, origin).toBe(403);
    }
  });

  it("leaves an HTTP request with another origin to the browser same-origin rule", async () => {
    const res = await app().inject({
      method: "GET",
      url: "/api/procedure",
      headers: { origin: "https://other.example.com" },
    });

    expect(res.statusCode).toBe(200);
  });
});
