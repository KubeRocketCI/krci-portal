import Fastify, { type FastifyInstance } from "fastify";
import { mockSession } from "@my-project/trpc/__mocks__/session.js";
import { registerOpenApi } from "../openapi.js";
import { genRequestId, registerServerErrors } from "../serverErrors.js";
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
