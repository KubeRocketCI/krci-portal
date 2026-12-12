/**
 * Fastify refuses a path parameter above `maxParamLength` (default 100) with 404.
 * A tRPC batch path and a name of 253 characters are longer.
 */
export const ROUTER_OPTIONS = { maxParamLength: 5000 };
