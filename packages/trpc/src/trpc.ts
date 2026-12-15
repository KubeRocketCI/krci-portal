import { initTRPC, type TRPCDefaultErrorShape } from "@trpc/server";
import type { OpenApiMeta } from "trpc-to-openapi";
import { findHttpError, HttpStatusError } from "./clients/http/index.js";
import type { TRPCContext } from "./context/types.js";
import { httpStatusPhrase } from "./utils/httpStatusPhrase/index.js";

/** A 5xx sends the status phrase and the request id; the error goes to the log (`logTRPCError`, apps/server). */
export function formatError({
  shape,
  error,
  ctx,
}: {
  shape: TRPCDefaultErrorShape;
  error: { cause?: unknown };
  ctx?: { req?: { id?: string } };
}) {
  const serverFault = shape.data.httpStatus >= 500;
  const httpError = serverFault ? undefined : findHttpError(error.cause);
  const upstream = httpError instanceof HttpStatusError ? httpError : undefined;
  const { stack, ...data } = shape.data;

  return {
    ...shape,
    message: serverFault ? httpStatusPhrase(shape.data.httpStatus) : shape.message,
    data: {
      ...data,
      ...(serverFault ? {} : { stack }),
      source: (error.cause as Record<string, unknown> | undefined)?.source as string | undefined,
      requestId: serverFault ? ctx?.req?.id : upstream?.requestId,
      problemDetail: upstream?.problemDetail,
    },
  };
}

/**
 * `successStatus`: HTTP status of the REST answer of the route; default 200.
 * `registerProcedureRoute` sets it on the reply, `buildOpenApiDocument` moves the generated 200 response to it.
 */
export type PortalMeta = OpenApiMeta & { successStatus?: 200 | 201 | 202 };

export const t = initTRPC.context<TRPCContext>().meta<PortalMeta>().create({
  errorFormatter: formatError,
});

export const router = t.router;
export const publicProcedure = t.procedure;
