import type { FastifyReply } from "fastify";

/**
 * Aborts when the connection closes before the answer is sent.
 * Fastify `request.signal` follows the request stream, which closes once Node has read a body.
 */
export function connectionSignal(res: FastifyReply): AbortSignal {
  const controller = new AbortController();
  res.raw.once("close", () => {
    if (!res.raw.writableFinished) controller.abort();
  });
  return controller.signal;
}
