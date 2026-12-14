import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { z } from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import {
  createHttpService,
  withTRPCErrors,
  findHttpError,
  HttpError,
  HttpStatusError,
  HttpTimeoutError,
  HttpCancelledError,
  HttpNetworkError,
  HttpNotConfiguredError,
  INTEGRATIONS,
  notConfiguredError,
  toIntegration,
} from "./index.js";

const BASE = "https://svc.example.com";

function makeService(overrides: Partial<Parameters<typeof createHttpService>[0]> = {}) {
  return createHttpService({ name: "TestService", baseURL: BASE, timeoutMs: 1_000, ...overrides });
}

function stubFetch(response: Response) {
  const fetchMock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** Rejects with an AbortError as soon as the request signal fires, like a hung upstream. */
function stubHangingFetch() {
  const fetchMock = vi.fn(
    (_url: string, init: { signal?: AbortSignal } = {}) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      })
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function jsonResponse(body: unknown, init?: ResponseInit) {
  return new Response(JSON.stringify(body), { status: 200, ...init });
}

function requestedUrl(fetchMock: ReturnType<typeof vi.fn>): string {
  return String(fetchMock.mock.calls[0]?.[0]);
}

function requestInit(fetchMock: ReturnType<typeof vi.fn>): RequestInit {
  return fetchMock.mock.calls[0]?.[1] as RequestInit;
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createHttpService", () => {
  it("throws when the base URL is empty", () => {
    expect(() => createHttpService({ name: "TestService", baseURL: "", timeoutMs: 1_000 })).toThrow(
      "TestService base URL is not configured"
    );
  });

  it("strips trailing slashes from the base URL", async () => {
    const fetchMock = stubFetch(jsonResponse({}));
    await createHttpService({ name: "TestService", baseURL: `${BASE}///`, timeoutMs: 1_000 }).json("/api/v1/things");

    expect(requestedUrl(fetchMock)).toBe(`${BASE}/api/v1/things`);
  });

  it("sends the configured headers alongside a JSON Accept header", async () => {
    const fetchMock = stubFetch(jsonResponse({}));
    await makeService({ headers: { "X-Api-Key": "secret" } }).json("/things");

    expect(requestInit(fetchMock).headers).toEqual({ Accept: "application/json", "X-Api-Key": "secret" });
  });

  it("forwards the method and body", async () => {
    const fetchMock = stubFetch(jsonResponse({}));
    await makeService().json("/things", { method: "POST", body: '{"a":1}' });

    expect(requestInit(fetchMock)).toMatchObject({ method: "POST", body: '{"a":1}' });
  });
});

describe("createHttpService query serialization", () => {
  it("omits undefined, null and empty-string values", async () => {
    const fetchMock = stubFetch(jsonResponse({}));
    await makeService().json("/things", {
      query: { keep: "yes", missing: undefined, empty: "", nulled: null },
    });

    expect(requestedUrl(fetchMock)).toBe(`${BASE}/things?keep=yes`);
  });

  it("keeps false and zero", async () => {
    const fetchMock = stubFetch(jsonResponse({}));
    await makeService().json("/things", { query: { suppressed: false, page: 0 } });

    expect(requestedUrl(fetchMock)).toBe(`${BASE}/things?suppressed=false&page=0`);
  });

  it("percent-encodes keys and values", async () => {
    const fetchMock = stubFetch(jsonResponse({}));
    await makeService().json("/things", { query: { filter: "a b&c=d" } });

    expect(requestedUrl(fetchMock)).toBe(`${BASE}/things?filter=a+b%26c%3Dd`);
  });

  it("adds no question mark when every value is dropped", async () => {
    const fetchMock = stubFetch(jsonResponse({}));
    await makeService().json("/things", { query: { missing: undefined } });

    expect(requestedUrl(fetchMock)).toBe(`${BASE}/things`);
  });
});

describe("createHttpService non-2xx responses", () => {
  it("throws an HttpStatusError carrying the status and the body", async () => {
    stubFetch(new Response("project gone", { status: 404, statusText: "Not Found" }));

    const error = await makeService()
      .json("/things")
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(HttpStatusError);
    expect(error).toMatchObject({
      status: 404,
      statusText: "Not Found",
      body: "project gone",
      service: "TestService",
      url: `${BASE}/things`,
    });
  });

  it("keeps the response body out of the message, which tRPC forwards to the browser", async () => {
    stubFetch(
      new Response("token=s3cret leaked from an internal host", {
        status: 500,
        statusText: "Internal Server Error",
      })
    );

    const error = (await makeService()
      .json("/things")
      .catch((caught: unknown) => caught)) as HttpStatusError;

    expect(error.message).toBe("TestService request failed: 500 Internal Server Error");
    expect(error.message).not.toContain("s3cret");
    expect(error.body).toContain("s3cret");
  });

  describe("problemDetail", () => {
    const problemBody = JSON.stringify({
      type: "about:blank",
      title: "Bad Request",
      status: 400,
      detail: "The operation is not supported for this git server.",
    });

    async function failWith(response: Response, exposeProblemDetail = true): Promise<HttpStatusError> {
      stubFetch(response);
      return (await makeService({ exposeProblemDetail })
        .json("/things")
        .catch((caught: unknown) => caught)) as HttpStatusError;
    }

    it("carries the detail of a problem+json body and keeps it out of the message", async () => {
      const error = await failWith(
        new Response(problemBody, {
          status: 400,
          statusText: "Bad Request",
          headers: { "Content-Type": "application/problem+json" },
        })
      );

      expect(error.problemDetail).toBe("The operation is not supported for this git server.");
      expect(error.message).toBe("TestService request failed: 400 Bad Request");
    });

    it("is undefined for a service without exposeProblemDetail", async () => {
      const error = await failWith(
        new Response(problemBody, {
          status: 400,
          statusText: "Bad Request",
          headers: { "Content-Type": "application/problem+json" },
        }),
        false
      );

      expect(error.problemDetail).toBeUndefined();
    });

    it("ignores a body that is not declared as problem+json", async () => {
      const error = await failWith(
        new Response(problemBody, {
          status: 400,
          statusText: "Bad Request",
          headers: { "Content-Type": "application/json" },
        })
      );

      expect(error.problemDetail).toBeUndefined();
    });

    it.each([
      ["invalid JSON", "not json"],
      ["a missing detail", JSON.stringify({ title: "Bad Request" })],
      ["a non-string detail", JSON.stringify({ detail: { nested: true } })],
      ["a blank detail", JSON.stringify({ detail: "   " })],
    ])("is undefined for %s", async (_, body) => {
      const error = await failWith(
        new Response(body, {
          status: 400,
          statusText: "Bad Request",
          headers: { "Content-Type": "application/problem+json" },
        })
      );

      expect(error.problemDetail).toBeUndefined();
    });

    it("truncates a very long detail", async () => {
      const error = await failWith(
        new Response(JSON.stringify({ detail: "x".repeat(1000) }), {
          status: 400,
          statusText: "Bad Request",
          headers: { "Content-Type": "application/problem+json; charset=utf-8" },
        })
      );

      expect(Array.from(error.problemDetail ?? "")).toHaveLength(300);
      expect(error.problemDetail?.endsWith("…")).toBe(true);
    });

    it("truncates at a code point boundary", async () => {
      const error = await failWith(
        new Response(JSON.stringify({ detail: "😀".repeat(400) }), {
          status: 400,
          statusText: "Bad Request",
          headers: { "Content-Type": "application/problem+json" },
        })
      );

      expect(error.problemDetail).toBe(`${"😀".repeat(299)}…`);
    });
  });

  it("carries the X-Request-Id response header as requestId", async () => {
    stubFetch(
      new Response("upstream rejected the token", {
        status: 502,
        statusText: "Bad Gateway",
        headers: { "X-Request-Id": "gf-pod/abc123-000042" },
      })
    );

    const error = (await makeService()
      .json("/things")
      .catch((caught: unknown) => caught)) as HttpStatusError;

    expect(error).toBeInstanceOf(HttpStatusError);
    expect(error.requestId).toBe("gf-pod/abc123-000042");
    expect(error.message).not.toContain("gf-pod/abc123-000042");
  });

  it("leaves requestId undefined without an X-Request-Id response header", async () => {
    stubFetch(new Response("bad token", { status: 401, statusText: "Unauthorized" }));

    const error = (await makeService()
      .json("/things")
      .catch((caught: unknown) => caught)) as HttpStatusError;

    expect(error).toBeInstanceOf(HttpStatusError);
    expect(error.requestId).toBeUndefined();
  });

  it("leaves requestId undefined for an empty X-Request-Id response header", async () => {
    stubFetch(new Response("nope", { status: 500, headers: { "X-Request-Id": "" } }));

    const error = (await makeService()
      .json("/things")
      .catch((caught: unknown) => caught)) as HttpStatusError;

    expect(error.requestId).toBeUndefined();
  });

  it("is not a TRPCError, so router catch blocks can classify it themselves", async () => {
    stubFetch(new Response("nope", { status: 500 }));

    await expect(makeService().json("/things")).rejects.not.toBeInstanceOf(TRPCError);
  });
});

describe("createHttpService cancellation", () => {
  it("reports a hung upstream as a timeout naming its own budget", async () => {
    stubHangingFetch();

    const error = (await makeService({ timeoutMs: 10 })
      .json("/things")
      .catch((caught: unknown) => caught)) as HttpTimeoutError;

    expect(error).toBeInstanceOf(HttpTimeoutError);
    expect(error.message).toBe("TestService request timed out after 10ms");
  });

  it("reports a caller disconnect as cancelled, not as a timeout", async () => {
    stubHangingFetch();
    const controller = new AbortController();
    const pending = makeService({ timeoutMs: 30_000 }).json("/things", { signal: controller.signal });
    controller.abort();

    const error = await pending.catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(HttpCancelledError);
    expect(error).not.toBeInstanceOf(HttpTimeoutError);
  });

  // The Prometheus procedures pass AbortSignal.timeout(budget) as the caller signal. A budget
  // expiry is a timeout, not a disconnect, and the routers classify it as GATEWAY_TIMEOUT.
  it("reports an expired caller budget as a timeout, not a cancellation", async () => {
    stubHangingFetch();

    const error = await makeService({ timeoutMs: 30_000 })
      .json("/things", { signal: AbortSignal.timeout(10) })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(HttpTimeoutError);
    expect((error as HttpTimeoutError).message).toBe("TestService request timed out");
  });

  it("reports a TimeoutError from the runtime as a timeout", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(Object.assign(new Error("The operation was aborted"), { name: "TimeoutError" }))
    );

    await expect(makeService({ timeoutMs: 25 }).json("/things")).rejects.toBeInstanceOf(HttpTimeoutError);
  });

  it("reports a socket failure as HttpNetworkError keeping the runtime error as the cause", async () => {
    const socketError = new TypeError("fetch failed");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(socketError));

    const error = (await makeService()
      .json("/things")
      .catch((caught: unknown) => caught)) as HttpNetworkError;

    expect(error).toBeInstanceOf(HttpNetworkError);
    expect(error.service).toBe("TestService");
    expect(error.cause).toBe(socketError);
  });

  it("passes a failure that is neither transport nor abort through untouched", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("boom")));

    const error = await makeService()
      .json("/things")
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(HttpError);
  });

  it("reports a socket dropped while reading the body as HttpNetworkError", async () => {
    const socketError = Object.assign(new Error("other side closed"), { code: "UND_ERR_SOCKET" });
    stubFetch(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.error(new TypeError("terminated", { cause: socketError }));
          },
        })
      )
    );

    await expect(makeService().json("/things")).rejects.toBeInstanceOf(HttpNetworkError);
  });

  it("passes a TypeError that is not a connection failure through untouched", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Headers.append: invalid value")));

    const error = await makeService()
      .json("/things")
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(TypeError);
    expect(error).not.toBeInstanceOf(HttpError);
  });
});

describe("findHttpError", () => {
  const httpError = new HttpNetworkError("TestService");

  it("returns the error itself when it is an HttpError", () => {
    expect(findHttpError(httpError)).toBe(httpError);
  });

  it("walks through TRPCError wrappers", () => {
    const inner = new TRPCError({ code: "INTERNAL_SERVER_ERROR", cause: httpError });
    const outer = new TRPCError({ code: "INTERNAL_SERVER_ERROR", cause: inner });

    expect(findHttpError(outer)).toBe(httpError);
  });

  it("walks an arbitrarily long chain", () => {
    let chain: Error = httpError;
    for (let i = 0; i < 20; i += 1) {
      chain = new Error(`level ${i}`, { cause: chain });
    }

    expect(findHttpError(chain)).toBe(httpError);
  });

  it("terminates on a cause cycle", () => {
    const a = new Error("a");
    const b = new Error("b", { cause: a });
    a.cause = b;

    expect(findHttpError(a)).toBeUndefined();
  });

  it.each([undefined, null, "boom", { cause: httpError }])("returns undefined for non-Error input %j", (input) => {
    expect(findHttpError(input)).toBeUndefined();
  });
});

describe("notConfiguredError", () => {
  it("names the variable in the message and the service in the cause", () => {
    const error = notConfiguredError("SonarQube", "SONAR_TOKEN");

    expect(error).toBeInstanceOf(TRPCError);
    expect(error.code).toBe("INTERNAL_SERVER_ERROR");
    expect(error.message).toBe("SONAR_TOKEN environment variable is not configured");
    expect(error.cause).toBeInstanceOf(HttpNotConfiguredError);
    expect((error.cause as HttpNotConfiguredError).service).toBe("SonarQube");
  });
});

describe("toIntegration", () => {
  it.each(INTEGRATIONS)("maps %s to itself", (service) => {
    expect(toIntegration(service)).toBe(service);
  });

  it.each(["SENTINEL-LEAK", "sonarqube", "", 1, null, undefined])("rejects %j", (value) => {
    expect(toIntegration(value)).toBeUndefined();
  });
});

describe("withTRPCErrors", () => {
  function wrapped(overrides: Partial<Parameters<typeof createHttpService>[0]> = {}) {
    return withTRPCErrors(makeService(overrides));
  }

  it.each([
    [400, "BAD_REQUEST"],
    [401, "FORBIDDEN"],
    [403, "FORBIDDEN"],
    [404, "NOT_FOUND"],
    [408, "TIMEOUT"],
    [409, "CONFLICT"],
    [429, "TOO_MANY_REQUESTS"],
    [418, "INTERNAL_SERVER_ERROR"],
    [500, "INTERNAL_SERVER_ERROR"],
    [502, "BAD_GATEWAY"],
    [503, "SERVICE_UNAVAILABLE"],
    [504, "GATEWAY_TIMEOUT"],
  ])("maps status %i to the tRPC code %s", async (status, code) => {
    stubFetch(new Response("nope", { status }));

    await expect(wrapped().json("/things")).rejects.toMatchObject({ code });
  });

  it("never maps 401 to UNAUTHORIZED, which would log the portal user out", async () => {
    stubFetch(new Response("bad token", { status: 401 }));

    await expect(wrapped().json("/things")).rejects.not.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("keeps the original error as the cause", async () => {
    stubFetch(new Response("nope", { status: 404 }));

    const error = (await wrapped()
      .json("/things")
      .catch((caught: unknown) => caught)) as TRPCError;

    expect(error).toBeInstanceOf(TRPCError);
    expect(error.cause).toBeInstanceOf(HttpStatusError);
    expect((error.cause as HttpStatusError).status).toBe(404);
  });

  it("maps a timeout to TIMEOUT", async () => {
    stubHangingFetch();

    await expect(wrapped({ timeoutMs: 10 }).json("/things")).rejects.toMatchObject({ code: "TIMEOUT" });
  });

  it("maps a caller disconnect to CLIENT_CLOSED_REQUEST", async () => {
    stubHangingFetch();
    const controller = new AbortController();
    const pending = wrapped({ timeoutMs: 30_000 }).json("/things", { signal: controller.signal });
    controller.abort();

    await expect(pending).rejects.toMatchObject({ code: "CLIENT_CLOSED_REQUEST" });
  });

  it("passes a ZodError through untouched", async () => {
    stubFetch(jsonResponse({ total: "seven" }));

    const error = await wrapped()
      .json("/things", { schema: z.object({ total: z.number() }) })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(z.ZodError);
    expect(error).not.toBeInstanceOf(TRPCError);
  });

  it("passes a network failure through as HttpNetworkError, not TRPCError", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));

    const error = await wrapped()
      .json("/things")
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(HttpNetworkError);
    expect(error).not.toBeInstanceOf(TRPCError);
  });
});

describe("createHttpService.json", () => {
  const schema = z.object({ total: z.number() });

  it("returns the decoded body when no schema is given", async () => {
    stubFetch(jsonResponse({ anything: true }));

    await expect(makeService().json("/things")).resolves.toEqual({ anything: true });
  });

  it("returns the parsed body when the schema matches", async () => {
    stubFetch(jsonResponse({ total: 7 }));

    await expect(makeService().json("/things", { schema })).resolves.toEqual({ total: 7 });
  });

  it("throws the ZodError when the schema does not match", async () => {
    stubFetch(jsonResponse({ total: "seven" }));

    await expect(makeService().json("/things", { schema })).rejects.toThrow(z.ZodError);
  });
});

describe("createHttpService.jsonWithHeaders", () => {
  it("returns the body and the response headers", async () => {
    stubFetch(jsonResponse([], { headers: { "x-total-count": "42" } }));

    const { data, headers } = await makeService().jsonWithHeaders("/things");

    expect(data).toEqual([]);
    expect(headers.get("x-total-count")).toBe("42");
  });

  it("throws an HttpStatusError before any header is read", async () => {
    stubFetch(new Response("nope", { status: 500 }));

    await expect(makeService().jsonWithHeaders("/things")).rejects.toBeInstanceOf(HttpStatusError);
  });
});

describe("createHttpService.text", () => {
  it("returns the raw body and asks for text", async () => {
    const fetchMock = stubFetch(new Response("line one\nline two", { status: 200 }));

    await expect(makeService().text("/logs/abc")).resolves.toBe("line one\nline two");
    expect(requestInit(fetchMock).headers).toEqual({ Accept: "text/plain" });
  });

  function chunkedResponse(text: string, size: number): Response {
    const bytes = new TextEncoder().encode(text);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let at = 0; at < bytes.byteLength; at += size) controller.enqueue(bytes.subarray(at, at + size));
        controller.close();
      },
    });
    return new Response(stream, { status: 200 });
  }

  it("textChunks gives the body in order as text, with characters split across byte chunks whole", async () => {
    const fetchMock = stubFetch(chunkedResponse("ééé\nlast é line\n", 3));
    const pieces: string[] = [];

    await makeService().textChunks("/logs/abc", (text) => pieces.push(text));

    expect(pieces.join("")).toBe("ééé\nlast é line\n");
    expect(pieces.every((piece) => !piece.includes("�"))).toBe(true);
    expect(requestInit(fetchMock).headers).toEqual({ Accept: "text/plain" });
  });

  it("textChunks gives a non-2xx answer as HttpStatusError", async () => {
    stubFetch(new Response("missing", { status: 404, statusText: "Not Found" }));

    await expect(makeService().textChunks("/logs/abc", () => {})).rejects.toBeInstanceOf(HttpStatusError);
  });
});
