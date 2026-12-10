import type { FastifyInstance } from "fastify";

/**
 * Accepts a WebSocket upgrade of the scope only with `Origin` equal to the origin of PORTAL_URL. The browser sends the
 * session cookie on an upgrade from a sibling origin of the same site (SameSite does not stop it), and CORS does not
 * cover WebSockets. The only WebSocket client is the Portal UI, and a browser always sends `Origin`.
 */
export function registerWebSocketOriginCheck(
  scope: FastifyInstance,
  portalUrl: string
): void {
  const portalOrigin = new URL(portalUrl).origin;

  scope.addHook("onRequest", async (req, reply) => {
    if (req.headers.upgrade?.toLowerCase() !== "websocket") return;
    if (req.headers.origin !== portalOrigin) {
      return reply.code(403).send();
    }
  });
}
