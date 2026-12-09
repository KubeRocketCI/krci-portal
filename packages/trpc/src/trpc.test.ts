import { describe, it, expect } from "vitest";
import type { TRPCDefaultErrorShape } from "@trpc/server";
import { HttpStatusError } from "./clients/http/index.js";
import { formatError } from "./trpc.js";

describe("formatError", () => {
  const baseShape: TRPCDefaultErrorShape = {
    code: -32003,
    data: { code: "FORBIDDEN", httpStatus: 403 },
    message: "test error",
  };

  it("should include source from cause when present", () => {
    const result = formatError({
      shape: baseShape,
      error: { cause: { source: "k8s", statusCode: 401 } },
    });

    expect(result.data.source).toBe("k8s");
    expect(result.data.code).toBe("FORBIDDEN");
    expect(result.data.httpStatus).toBe(403);
  });

  it("should set source to undefined when cause has no source", () => {
    const result = formatError({
      shape: baseShape,
      error: { cause: { statusCode: 500 } },
    });

    expect(result.data.source).toBeUndefined();
  });

  it("should set source to undefined when cause is undefined", () => {
    const result = formatError({
      shape: baseShape,
      error: {},
    });

    expect(result.data.source).toBeUndefined();
    expect(result.data.code).toBe("FORBIDDEN");
  });

  describe("problemDetail", () => {
    const detail = "The operation is not supported for this git server.";

    function statusError(status: number) {
      return new HttpStatusError({
        service: "GitFusion",
        url: "https://gitfusion.example.com/api/v1/pull-requests",
        status,
        statusText: "Status",
        body: JSON.stringify({ detail }),
        problemDetail: detail,
      });
    }

    function shapeWith(httpStatus: number): TRPCDefaultErrorShape {
      return { ...baseShape, data: { ...baseShape.data, httpStatus } };
    }

    it("is exposed when the tRPC status is 4xx", () => {
      const result = formatError({ shape: shapeWith(400), error: { cause: statusError(400) } });

      expect(result.data.problemDetail).toBe(detail);
    });

    it("is withheld for a 5xx answer", () => {
      const result = formatError({ shape: shapeWith(500), error: { cause: statusError(500) } });

      expect(result.data.problemDetail).toBeUndefined();
    });

    it("is withheld for an upstream 4xx that maps to a tRPC 500", () => {
      const result = formatError({ shape: shapeWith(500), error: { cause: statusError(422) } });

      expect(result.data.problemDetail).toBeUndefined();
    });

    it("is undefined for a non-HTTP cause", () => {
      const result = formatError({ shape: baseShape, error: { cause: new Error("boom") } });

      expect(result.data.problemDetail).toBeUndefined();
    });
  });

  describe("requestId", () => {
    function statusError(requestId?: string) {
      return new HttpStatusError({
        service: "GitFusion",
        url: "https://gitfusion.example.com/api/v1/branches",
        status: 502,
        statusText: "Bad Gateway",
        body: "",
        requestId,
      });
    }

    it("is taken from an HttpStatusError cause", () => {
      const result = formatError({
        shape: baseShape,
        error: { cause: statusError("gf-pod/abc123-000042") },
      });

      expect(result.data.requestId).toBe("gf-pod/abc123-000042");
    });

    it("is taken from an HttpStatusError nested one level down the cause chain", () => {
      const wrapper = new Error("wrapper", { cause: statusError("gf-pod/def456-000007") });

      const result = formatError({
        shape: baseShape,
        error: { cause: wrapper },
      });

      expect(result.data.requestId).toBe("gf-pod/def456-000007");
    });

    it.each([
      ["an HttpStatusError without a request id", { cause: statusError() }],
      ["a non-HTTP cause", { cause: new Error("boom") }],
      ["no cause", {}],
    ])("is undefined for %s", (_, error) => {
      const result = formatError({ shape: baseShape, error });

      expect(result.data.requestId).toBeUndefined();
    });
  });

  describe("server fault", () => {
    const INTERNAL =
      "Kubernetes API request failed: 500 Internal Server Error. Internal error occurred: failed calling webhook: dial tcp 10.96.0.1:443";
    const ctx = { req: { id: "7f1c2a9e-0b4d-4c55-9a51-3f7a1e2b9c10" } };

    function shapeWith(httpStatus: number, code: TRPCDefaultErrorShape["data"]["code"]): TRPCDefaultErrorShape {
      return { code: -32603, message: INTERNAL, data: { code, httpStatus } };
    }

    it.each([
      [500, "INTERNAL_SERVER_ERROR", "Internal Server Error"],
      [502, "BAD_GATEWAY", "Bad Gateway"],
      [503, "SERVICE_UNAVAILABLE", "Service Unavailable"],
      [504, "GATEWAY_TIMEOUT", "Gateway Timeout"],
    ] as const)("a %i sends the status phrase and the request id of the log line", (status, code, phrase) => {
      const result = formatError({ shape: shapeWith(status, code), error: {}, ctx });

      expect(result.message).toBe(phrase);
      expect(result.data.requestId).toBe(ctx.req.id);
      expect(JSON.stringify(result)).not.toContain("10.96.0.1");
    });

    it("a 5xx with an upstream request id sends the request id of the log line", () => {
      const upstream = new HttpStatusError({
        service: "GitFusion",
        url: "https://gitfusion.example.com/api/v1/branches",
        status: 502,
        statusText: "Bad Gateway",
        body: "",
        requestId: "gf-pod/abc123-000042",
      });

      const result = formatError({ shape: shapeWith(502, "BAD_GATEWAY"), error: { cause: upstream }, ctx });

      expect(result.data.requestId).toBe(ctx.req.id);
    });

    it("a 5xx with no context sends the status phrase", () => {
      const result = formatError({ shape: shapeWith(500, "INTERNAL_SERVER_ERROR"), error: {} });

      expect(result.message).toBe("Internal Server Error");
      expect(result.data.requestId).toBeUndefined();
    });

    it("a 5xx drops the stack", () => {
      const shape = shapeWith(500, "INTERNAL_SERVER_ERROR");
      shape.data.stack = `Error: ${INTERNAL}\n    at handler (/app/server.js:1:1)`;

      const result = formatError({ shape, error: {}, ctx });

      expect(result.data).not.toHaveProperty("stack");
    });

    it("a 4xx keeps its message", () => {
      const result = formatError({ shape: baseShape, error: {}, ctx });

      expect(result.message).toBe("test error");
    });
  });
});
