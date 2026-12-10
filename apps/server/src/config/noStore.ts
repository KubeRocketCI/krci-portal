import type { FastifyInstance } from "fastify";

/** tRPC answers hold session data, some the Caller token. */
export function registerNoStore(scope: FastifyInstance): void {
  scope.addHook("onSend", async (_req, reply, payload) => {
    reply.header("Cache-Control", "no-store");
    return payload;
  });
}
