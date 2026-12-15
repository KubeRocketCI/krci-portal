// Error envelope for the hand-written `/rest/*` routes in `openapi.ts`.

import {
  findHttpError,
  HttpCancelledError,
  HttpNetworkError,
  HttpNotConfiguredError,
  HttpStatusError,
  HttpTimeoutError,
  httpStatusPhrase,
  invalidInputParams,
  notConfiguredMessage,
  restErrorMessage,
  toIntegration,
  toRestErrorReason,
  type RestErrorReason,
} from "@my-project/trpc";
import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import {
  TRPC_ERROR_CODES_BY_KEY,
  type TRPC_ERROR_CODE_KEY,
} from "@trpc/server/rpc";
import type { FastifyReply, FastifyRequest } from "fastify";

export interface RestErrorBody {
  error: { code: string; reason?: RestErrorReason; message: string };
}

export interface RestErrorResponse {
  status: number;
  body: RestErrorBody;
  /** Log the original error server-side. */
  shouldLog: boolean;
}

const TRPC_CODES = Object.keys(
  TRPC_ERROR_CODES_BY_KEY
) as TRPC_ERROR_CODE_KEY[];

/**
 * Map an error thrown by a proxied procedure to the REST envelope.
 *
 * Order:
 * 1. A transport failure on the cause chain: not configured → 503,
 *    unreachable → 503, timeout → 504, cancelled by the caller → 499.
 *    An `AbortError` raised on `req.signal`, also under a `TRPCError` cause, is also 499.
 * 2. A `TRPCError` with any code other than INTERNAL_SERVER_ERROR keeps
 *    tRPC's status and code, plus a `reason` tag when the cause carries one.
 *    This includes a procedure's own translation of an upstream status.
 * 3. An untranslated upstream error response → 502.
 * 4. Any other error → 500, keeping a `reason` tag from a `TRPCError` cause.
 *
 * `message`: the tag message built from `cause.params`, else the status
 * phrase or `INTEGRATIONS`. Never the procedure message.
 * Every 5xx is logged, except a known integration that is not configured.
 */
export function restErrorResponse(error: unknown): RestErrorResponse {
  const upstream = findHttpError(error);

  if (upstream instanceof HttpNotConfiguredError) {
    const service = toIntegration(upstream.service);
    return envelope(503, "SERVICE_UNAVAILABLE", {
      message: service && notConfiguredMessage(service),
      shouldLog: !service,
    });
  }
  if (upstream instanceof HttpNetworkError) {
    return envelope(503, "SERVICE_UNAVAILABLE");
  }
  if (upstream instanceof HttpTimeoutError) {
    return envelope(504, "GATEWAY_TIMEOUT");
  }
  if (upstream instanceof HttpCancelledError) {
    return envelope(499, "CLIENT_CLOSED_REQUEST");
  }
  if (isAbortError(error)) {
    return envelope(499, "CLIENT_CLOSED_REQUEST");
  }

  if (error instanceof TRPCError && error.code !== "INTERNAL_SERVER_ERROR") {
    return envelope(
      getHTTPStatusCodeFromError(error),
      toPublicCode(error.code),
      publicReason(error)
    );
  }

  if (upstream instanceof HttpStatusError) {
    return envelope(502, "BAD_GATEWAY");
  }

  return envelope(
    500,
    "INTERNAL_SERVER_ERROR",
    error instanceof TRPCError ? publicReason(error) : {}
  );
}

function publicReason(error: TRPCError): {
  reason?: RestErrorReason;
  message?: string;
} {
  const issues = zodIssues(error.cause);
  if (error.code === "BAD_REQUEST" && issues) {
    return {
      reason: "invalid_input",
      message: restErrorMessage("invalid_input", invalidInputParams(issues)),
    };
  }
  const reason = toRestErrorReason(causeField(error.cause, "reason"));
  if (!reason) return {};
  return {
    reason,
    message: restErrorMessage(reason, causeField(error.cause, "params")),
  };
}

/**
 * Send the mapped envelope and end the request. Returns the reply so handlers
 * can `return` it. The original error goes to the server log only.
 *
 * A string `cause.reason` outside `REST_ERROR_REASONS` is logged at warn:
 * register it if it is public API.
 * An input validation 400 and an authentication 401 are logged at warn: tRPC
 * and `protectedProcedure` raise them before the procedure, so no procedure
 * logs them.
 */
export function sendRestError(
  error: unknown,
  req: FastifyRequest,
  res: FastifyReply
): FastifyReply {
  const mapped = restErrorResponse(error);

  if (mapped.shouldLog) {
    req.log.error({ err: error }, "request failed");
  } else if (isRejectedBeforeProcedure(error)) {
    req.log.warn({ err: error }, "request rejected");
  }

  const dropped = unregisteredCauseReason(error);
  if (dropped !== undefined) {
    req.log.warn(
      { reason: dropped },
      "error reason not in REST_ERROR_REASONS; dropped from the response"
    );
  }

  const { reason, message } = mapped.body.error;
  if (reason !== undefined && message === httpStatusPhrase(mapped.status)) {
    req.log.warn(
      { reason },
      "error params do not match the reason; message is the status phrase"
    );
  }

  return res.status(mapped.status).send(mapped.body);
}

export function envelope(
  status: number,
  code: string,
  extra: {
    reason?: RestErrorReason;
    message?: string;
    shouldLog?: boolean;
  } = {}
): RestErrorResponse {
  const message = extra.message ?? httpStatusPhrase(status);
  return {
    status,
    body: {
      error: extra.reason
        ? { code, reason: extra.reason, message }
        : { code, message },
    },
    shouldLog: extra.shouldLog ?? status >= 500,
  };
}

/** Unknown codes collapse to INTERNAL_SERVER_ERROR. */
function toPublicCode(code: unknown): TRPC_ERROR_CODE_KEY {
  return TRPC_CODES.find((known) => known === code) ?? "INTERNAL_SERVER_ERROR";
}

/**
 * Structural: a `DOMException` from another realm fails `instanceof Error`.
 * Also true for a `TRPCError` that tRPC wrapped around an `AbortError`.
 */
function isAbortError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if ((error as { name?: unknown }).name === "AbortError") return true;
  return error instanceof TRPCError && isAbortError(error.cause);
}

function isRejectedBeforeProcedure(error: unknown): boolean {
  if (!(error instanceof TRPCError)) return false;
  if (error.code === "BAD_REQUEST" && zodIssues(error.cause)) return true;
  return (
    error.code === "UNAUTHORIZED" &&
    causeField(error.cause, "source") === "auth"
  );
}

/** Structural: the schema can come from another zod copy. */
function zodIssues(cause: unknown): unknown[] | undefined {
  const issues = causeField(cause, "issues");
  return causeField(cause, "name") === "ZodError" && Array.isArray(issues)
    ? issues
    : undefined;
}

function causeField(
  cause: unknown,
  key: "name" | "issues" | "reason" | "params" | "source"
): unknown {
  if (typeof cause !== "object" || cause === null) return undefined;
  return (cause as Record<string, unknown>)[key];
}

function unregisteredCauseReason(error: unknown): string | undefined {
  if (!(error instanceof TRPCError)) return undefined;
  const raw = causeField(error.cause, "reason");
  return typeof raw === "string" && toRestErrorReason(raw) === undefined
    ? raw
    : undefined;
}
