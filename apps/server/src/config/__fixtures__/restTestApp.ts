import Fastify, { type FastifyInstance } from "fastify";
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
  sessionUser: unknown = mockSession.user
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
  app.addHook("onRequest", async (req) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (req as any).session = { user: structuredClone(sessionUser) };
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

export function expectNoInternalText(text: string): void {
  for (const internal of INTERNAL_TEXTS) expect(text).not.toContain(internal);
}

export function logLineOf(
  logLines: string[],
  response: { headers: Record<string, unknown> },
  text: string
): string | undefined {
  const requestId = response.headers["x-request-id"];
  expect(requestId).toEqual(expect.any(String));
  return logLines.find(
    (line) => line.includes(`"reqId":"${requestId}"`) && line.includes(text)
  );
}
