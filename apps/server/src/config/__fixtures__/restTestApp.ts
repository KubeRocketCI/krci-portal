import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from "fastify";
import { expect } from "vitest";
import { mockSession } from "@my-project/trpc/__mocks__/session.js";
import { registerOpenApi } from "../openapi.js";
import { ROUTER_OPTIONS } from "../routerOptions.js";
import { genRequestId, registerServerErrors } from "../serverErrors.js";
import { INTERNAL_TEXTS } from "./pipelineRunStores.js";
import { createRegisterOpenApiOptions } from "./registerOpenApiOptions.js";

export interface RestErrorBody {
  error: { code: string; reason?: string; message: string };
}

/**
 * The REST routes with the error envelope and the session `sessionUser`; `null` sends no session.
 * `logLines` gets each server log line at `logLevel` or above.
 * A test file mocks the K8s and Tekton Results clients before it calls this.
 */
export async function createRestTestApp(
  logLevel: "info" | "warn",
  sessionUser: unknown = mockSession.user,
  options: {
    onRequest?: (req: FastifyRequest, reply: FastifyReply) => void;
  } = {}
): Promise<{ app: FastifyInstance; logLines: string[] }> {
  const logLines: string[] = [];
  const app = Fastify({
    logger: {
      level: logLevel,
      stream: { write: (line: string) => logLines.push(line) },
    },
    genReqId: genRequestId,
    routerOptions: ROUTER_OPTIONS,
  });
  registerServerErrors(app);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  app.decorateRequest("session", null as any);
  app.addHook("onRequest", async (req, reply) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (req as any).session = { user: structuredClone(sessionUser) };
    options.onRequest?.(req, reply);
  });
  registerOpenApi(app, createRegisterOpenApiOptions());
  await app.ready();
  return { app, logLines };
}

export function expectInvalidInput(
  response: { statusCode: number; json: () => unknown },
  message: string
): void {
  expect(response.statusCode).toBe(400);
  expect((response.json() as RestErrorBody).error).toEqual({
    code: "BAD_REQUEST",
    reason: "invalid_input",
    message,
  });
}

export const PERMISSION_ADVICE =
  "A platform administrator gives this permission. A call with the same token fails.";

/** Cursors in the scope of `nextCursor` that its list refuses. `badKeys`: sort keys that the list does not take. */
export function forgedCursors(
  nextCursor: string,
  badKeys: unknown[]
): string[] {
  const forged = (cursor: unknown) =>
    Buffer.from(JSON.stringify(cursor)).toString("base64url");
  const decoded = JSON.parse(
    Buffer.from(nextCursor, "base64url").toString()
  ) as Record<string, unknown>;
  return [
    "not-a-cursor",
    nextCursor.slice(0, -4),
    forged(decoded.n),
    forged({ ...decoded, q: "AAAAAAAAAAAAAAAAAAAAAA" }),
    ...badKeys.map((k) => forged({ ...decoded, k })),
    forged({ ...decoded, n: 7 }),
    forged({ ...decoded, n: "a".repeat(254) }),
    forged({ ...decoded, admin: true }),
    forged({ v: 1, q: decoded.q, k: 1, l: null, h: null }),
  ];
}

export function expectNoInternalText(text: string): void {
  for (const internal of INTERNAL_TEXTS) expect(text).not.toContain(internal);
}

export function logLinesOf(
  logLines: string[],
  response: { headers: Record<string, unknown> }
): string[] {
  const requestId = response.headers["x-request-id"];
  expect(requestId).toEqual(expect.any(String));
  return logLines.filter((line) => line.includes(`"reqId":"${requestId}"`));
}

export function logLineOf(
  logLines: string[],
  response: { headers: Record<string, unknown> },
  text: string
): string | undefined {
  return logLinesOf(logLines, response).find((line) => line.includes(text));
}
