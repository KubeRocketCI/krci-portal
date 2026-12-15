import { TRPCError } from "@trpc/server";
import {
  HttpNetworkError,
  HttpStatusError,
  HttpTimeoutError,
} from "@my-project/trpc";
import { expect, it } from "vitest";

/** Planted in every upstream-derived field of the stubbed errors. Must never appear in a response body. */
export const SENTINEL = "SENTINEL-LEAK";

/** Mirrors tRPC wrapping a thrown non-TRPCError inside a procedure. */
export function wrappedByTrpc(cause: unknown): TRPCError {
  return new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: SENTINEL,
    cause,
  });
}

/** Registers the upstream-failure tests of a Dependency-Track route; `getWithFailure` fails the upstream call with the error and sends the request. */
export function itMapsDependencyTrackFailures(
  getWithFailure: (
    error: unknown
  ) => Promise<{ statusCode: number; body: string; json: () => unknown }>
): void {
  it.each([401, 403, 500])(
    "gives 502 BAD_GATEWAY on an upstream %i",
    async (status) => {
      const response = await getWithFailure(
        wrappedByTrpc(
          new HttpStatusError({
            service: "Dependency-Track",
            url: `https://${SENTINEL}/api/v1/project/lookup`,
            status,
            statusText: SENTINEL,
            body: `{"detail":"${SENTINEL}"}`,
          })
        )
      );

      expect(response.statusCode).toBe(502);
      expect(response.json()).toEqual({
        error: { code: "BAD_GATEWAY", message: "Bad Gateway" },
      });
      expect(response.body).not.toContain(SENTINEL);
    }
  );

  it("gives 503 SERVICE_UNAVAILABLE when Dependency-Track is unreachable", async () => {
    const response = await getWithFailure(
      wrappedByTrpc(
        new HttpNetworkError("Dependency-Track", {
          cause: new TypeError(`fetch failed ${SENTINEL}`),
        })
      )
    );

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      error: { code: "SERVICE_UNAVAILABLE", message: "Service Unavailable" },
    });
    expect(response.body).not.toContain(SENTINEL);
  });

  it("gives 504 GATEWAY_TIMEOUT when Dependency-Track times out", async () => {
    const response = await getWithFailure(
      wrappedByTrpc(new HttpTimeoutError("Dependency-Track", 30_000, true))
    );

    expect(response.statusCode).toBe(504);
    expect(response.json()).toEqual({
      error: { code: "GATEWAY_TIMEOUT", message: "Gateway Timeout" },
    });
    expect(response.body).not.toContain(SENTINEL);
  });

  it("keeps 500 for a Portal defect wrapped by tRPC", async () => {
    const response = await getWithFailure(wrappedByTrpc(new Error(SENTINEL)));

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal Server Error",
      },
    });
    expect(response.body).not.toContain(SENTINEL);
  });
}
