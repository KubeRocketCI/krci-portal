import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import { HttpStatusError } from "@my-project/trpc";
import { TRPCError } from "@trpc/server";
import {
  genRequestId,
  logTRPCError,
  registerServerErrors,
} from "./serverErrors.js";

const INTERNAL = "connect ECONNREFUSED 10.96.0.1:443";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface LogLine {
  level: number;
  reqId?: string;
  msg: string;
  err?: { message: string };
}

let app: FastifyInstance;
let logs: LogLine[];

beforeEach(async () => {
  logs = [];
  app = Fastify({
    genReqId: genRequestId,
    logger: {
      level: "info",
      stream: { write: (line: string) => logs.push(JSON.parse(line)) },
    },
  });
  registerServerErrors(app);
  app.get("/fault", async () => {
    throw new Error(INTERNAL);
  });
  app.post("/echo", async (req) => req.body);
  await app.ready();
});

afterEach(async () => {
  await app.close();
});

describe("registerServerErrors", () => {
  it("sends the status phrase for a route error and logs the error with the request id", async () => {
    const res = await app.inject({ method: "GET", url: "/fault" });

    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal Server Error",
      },
    });
    expect(res.body).not.toContain("10.96.0.1");

    const requestId = res.headers["x-request-id"];
    expect(requestId).toMatch(UUID);
    expect(logs).toContainEqual(
      expect.objectContaining({
        reqId: requestId,
        msg: "request failed",
        err: expect.objectContaining({ message: INTERNAL }),
      })
    );
  });

  it("sends the status phrase for a body that is not valid JSON", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/echo",
      headers: { "content-type": "application/json" },
      payload: '{"a":',
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({
      error: { code: "BAD_REQUEST", message: "Bad Request" },
    });
  });

  it("sends a new request id on each response", async () => {
    const first = await app.inject({ method: "GET", url: "/fault" });
    const second = await app.inject({ method: "GET", url: "/fault" });

    expect(first.headers["x-request-id"]).not.toBe(
      second.headers["x-request-id"]
    );
  });

  it("does not take the request id from the client", async () => {
    const res = await app.inject({
      method: "GET",
      url: "/fault",
      headers: { "x-request-id": "chosen-by-client" },
    });

    expect(res.headers["x-request-id"]).toMatch(UUID);
  });
});

describe("logTRPCError", () => {
  function fakeLog() {
    return { error: vi.fn() };
  }

  it("logs a 5xx with the path on the request log", () => {
    const requestLog = fakeLog();
    const fallback = fakeLog();
    const error = new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: INTERNAL,
    });

    logTRPCError(fallback)({
      error,
      path: "k8s.list",
      ctx: { req: { log: requestLog } },
    });

    expect(requestLog.error).toHaveBeenCalledWith(
      { err: error, path: "k8s.list" },
      "request failed"
    );
    expect(fallback.error).not.toHaveBeenCalled();
  });

  it("logs the request id of an upstream service", () => {
    const requestLog = fakeLog();
    const error = new TRPCError({
      code: "BAD_GATEWAY",
      cause: new HttpStatusError({
        service: "GitFusion",
        url: "https://gitfusion.example.com/api/v1/branches",
        status: 502,
        statusText: "Bad Gateway",
        body: "",
        requestId: "gf-pod/abc123-000042",
      }),
    });

    logTRPCError(fakeLog())({ error, ctx: { req: { log: requestLog } } });

    expect(requestLog.error).toHaveBeenCalledWith(
      expect.objectContaining({ upstreamRequestId: "gf-pod/abc123-000042" }),
      "request failed"
    );
  });

  it("logs a 5xx with no context on the server log", () => {
    const fallback = fakeLog();
    const error = new TRPCError({ code: "BAD_GATEWAY" });

    logTRPCError(fallback)({ error, path: "k8s.list" });

    expect(fallback.error).toHaveBeenCalledOnce();
  });

  it("does not log a 4xx", () => {
    const requestLog = fakeLog();
    const error = new TRPCError({ code: "NOT_FOUND" });

    logTRPCError(fakeLog())({
      error,
      path: "k8s.get",
      ctx: { req: { log: requestLog } },
    });

    expect(requestLog.error).not.toHaveBeenCalled();
  });
});
