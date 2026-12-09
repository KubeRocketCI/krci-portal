import { randomUUID } from "node:crypto";
import { findHttpError, HttpStatusError } from "@my-project/trpc";
import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import {
  TRPC_ERROR_CODES_BY_KEY,
  type TRPC_ERROR_CODE_KEY,
} from "@trpc/server/rpc";
import type { FastifyInstance } from "fastify";
import { envelope } from "./rest-errors.js";

export const REQUEST_ID_HEADER = "x-request-id";

/** A client header is not read: the id names one server log line. */
export function genRequestId(): string {
  return randomUUID();
}

/** tRPC's own status table. BAD_REQUEST, not PARSE_ERROR, for 400. */
const CODE_BY_STATUS = new Map<number, TRPC_ERROR_CODE_KEY>();
for (const code of Object.keys(
  TRPC_ERROR_CODES_BY_KEY
) as TRPC_ERROR_CODE_KEY[]) {
  const status = getHTTPStatusCodeFromError(new TRPCError({ code }));
  if (!CODE_BY_STATUS.has(status) || code === "BAD_REQUEST") {
    CODE_BY_STATUS.set(status, code);
  }
}

function errorStatus(error: { statusCode?: unknown }): number {
  const status = error.statusCode;
  return typeof status === "number" && status >= 400 && status < 600
    ? status
    : 500;
}

export function registerServerErrors(fastify: FastifyInstance): void {
  fastify.addHook("onRequest", async (req, res) => {
    res.header(REQUEST_ID_HEADER, req.id);
  });

  fastify.setErrorHandler((error, req, res) => {
    const status = errorStatus(error as { statusCode?: unknown });
    if (status >= 500) {
      req.log.error({ err: error }, "request failed");
    } else {
      req.log.info({ err: error }, "request rejected");
    }
    const code =
      CODE_BY_STATUS.get(status) ??
      (status >= 500 ? "INTERNAL_SERVER_ERROR" : "BAD_REQUEST");
    return res.status(status).send(envelope(status, code).body);
  });
}

interface ErrorLog {
  error: (fields: object, message: string) => void;
}

interface TRPCErrorEvent {
  error: TRPCError;
  path?: string;
  ctx?: { req?: { log?: ErrorLog } };
}

export function logTRPCError(fallback: ErrorLog) {
  return ({ error, path, ctx }: TRPCErrorEvent): void => {
    if (getHTTPStatusCodeFromError(error) < 500) return;
    const upstream = findHttpError(error);
    (ctx?.req?.log ?? fallback).error(
      {
        err: error,
        path,
        upstreamRequestId:
          upstream instanceof HttpStatusError ? upstream.requestId : undefined,
      },
      "request failed"
    );
  };
}
