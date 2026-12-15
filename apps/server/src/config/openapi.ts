import {
  appRouter,
  buildOpenApiDocument,
  createCaller,
  createContext,
  type CustomSession,
  type RouterInput,
} from "@my-project/trpc";
import type { INotificationsStore, ISessionStore } from "@my-project/shared";
import { connectionSignal } from "./connectionSignal.js";
import { registerProcedureRoute } from "./procedureRoute.js";
import { sendRestError } from "./rest-errors.js";
import { TRPCError } from "@trpc/server";
import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";

interface OidcConfig {
  issuerURL: string;
  clientID: string;
  clientSecret: string;
  scope: string;
  codeChallengeMethod: string;
}

export interface RegisterOpenApiOptions {
  sessionStore: ISessionStore;
  notificationsStore: INotificationsStore;
  oidcConfig: OidcConfig;
  portalUrl: string;
}

/** Procedures served as `/rest/v1` routes from their `meta.openapi`. */
const PROCEDURE_ROUTES = [
  "config.oidc",
  "config.get",
  "pipelineRun.start",
  "pipelineRun.build",
  "pipelineRun.update",
  "pipelineRun.get",
  "pipelineRun.list",
  "pipelineRun.logs",
  "project.list",
  "project.get",
  "branch.list",
  "branch.get",
  "deployment.list",
  "deployment.get",
  "environment.list",
  "environment.get",
  "sonarqube.getProjects",
  "sonarqube.getProject",
  "sonarqube.getQualityGateDetails",
  "sonarqube.getProjectIssues",
  "sca.list",
  "sca.get",
  "sca.components",
  "sca.findings",
] as const;

/**
 * Registers the REST routes under `/rest/v1`, through `createCaller`:
 * - each procedure of `PROCEDURE_ROUTES`;
 * - `POST /resources/list` and `POST /resources/get`, which call `k8s.list` and `k8s.get`
 *   with the body; the exception to `registerProcedureRoute` in ADR 0007;
 * - `GET /openapi.json` outside production;
 * - the JSON 404 of every other path under `/rest/`.
 * `POST /v1/internal/events` is outside the contract: `internalEvents.ts` registers it
 * and its document entry is written below.
 *
 * `fastifyTRPCOpenApiPlugin` of trpc-to-openapi@2.4.0 passes Fastify request objects
 * where @trpc/server@11 expects `IncomingMessage` ("req.once is not a function").
 * TODO: replace the registration with that plugin once trpc-to-openapi ships tRPC v11
 * support. Paths, methods and JSON shapes stay the same.
 * Track: https://github.com/mcampa/trpc-to-openapi/issues
 */
export function registerOpenApi(
  fastify: FastifyInstance,
  opts: RegisterOpenApiOptions
) {
  const { sessionStore, notificationsStore, oidcConfig, portalUrl } = opts;

  async function buildCaller(req: FastifyRequest, res: FastifyReply) {
    const session = req.session as CustomSession;
    const ctx = await createContext({
      req,
      res,
      session,
      sessionStore,
      notificationsStore,
      oidcConfig,
      portalUrl,
    });
    return createCaller(ctx, { signal: connectionSignal(res) });
  }

  for (const path of PROCEDURE_ROUTES) {
    registerProcedureRoute(fastify, { router: appRouter, path, buildCaller });
  }

  // POST /rest/v1/resources/list (protected)
  fastify.post<{ Body: RouterInput["k8s"]["list"] }>(
    "/rest/v1/resources/list",
    async (req, res) => {
      try {
        const caller = await buildCaller(req, res);
        return await caller.k8s.list(req.body);
      } catch (error) {
        return sendRestError(error, req, res);
      }
    }
  );

  // POST /rest/v1/resources/get (protected)
  fastify.post<{ Body: RouterInput["k8s"]["get"] }>(
    "/rest/v1/resources/get",
    async (req, res) => {
      try {
        const caller = await buildCaller(req, res);
        return await caller.k8s.get(req.body);
      } catch (error) {
        return sendRestError(error, req, res);
      }
    }
  );

  // ---------------------------------------------------------------------------
  // OpenAPI spec (development only)
  // ---------------------------------------------------------------------------

  if (process.env.NODE_ENV !== "production") {
    const openApiDocument = buildOpenApiDocument();

    // `/v1/internal/events` is a raw Fastify route (see `internalEvents.ts`),
    // invisible to trpc-to-openapi, so its document entry is hand-authored.
    // It must mirror `notificationEventSchema` — the contract test asserts
    // the two stay in sync, so update both together.
    openApiDocument.components = openApiDocument.components ?? {};
    openApiDocument.components.securitySchemes = {
      ...openApiDocument.components.securitySchemes,
      internalEventsToken: {
        type: "apiKey",
        in: "header",
        name: "x-internal-events-token",
        description:
          "Shared secret configured via the INTERNAL_EVENTS_TOKEN env var. " +
          "Presented by the in-cluster Argo Events Sensor; not a user credential.",
      },
    };
    openApiDocument.paths = openApiDocument.paths ?? {};
    openApiDocument.paths["/v1/internal/events"] = {
      post: {
        operationId: "internal-events-ingest",
        summary: "Ingest a notification event (internal)",
        description:
          "Internal ingestion endpoint for the in-cluster Argo Events Sensor. " +
          "Idempotent on `id`: re-delivering an already-stored event is a no-op. " +
          "Tolerant reader: unknown body fields are ignored. " +
          "Responds 503 until INTERNAL_EVENTS_TOKEN is configured.",
        tags: ["internal"],
        security: [{ internalEventsToken: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: [
                  "id",
                  "type",
                  "severity",
                  "title",
                  "body",
                  "namespace",
                  "timestamp",
                ],
                additionalProperties: true,
                properties: {
                  id: { type: "string", minLength: 1, maxLength: 512 },
                  type: { type: "string", minLength: 1, maxLength: 256 },
                  severity: {
                    type: "string",
                    enum: ["info", "success", "warning", "error"],
                  },
                  title: { type: "string", minLength: 1, maxLength: 512 },
                  body: { type: "string", minLength: 1, maxLength: 4096 },
                  namespace: { type: "string", minLength: 1, maxLength: 253 },
                  link: {
                    type: "string",
                    pattern: "^/(?!/|\\\\)",
                    maxLength: 2048,
                  },
                  timestamp: { type: "string", minLength: 1, maxLength: 64 },
                },
              },
            },
          },
        },
        responses: {
          "204": {
            description: "Event stored (or already stored) and broadcast",
          },
          "400": { description: "Body failed schema validation" },
          "401": {
            description: "Missing or invalid x-internal-events-token header",
          },
          "413": { description: "Body exceeds the 32 KiB limit" },
          "503": { description: "INTERNAL_EVENTS_TOKEN is not configured" },
        },
      },
    };

    fastify.get("/rest/v1/openapi.json", async () => openApiDocument);
  }

  // ---------------------------------------------------------------------------
  // Unknown paths
  // ---------------------------------------------------------------------------

  // The router prefers this route to the SPA fallback `/*`.
  fastify.all("/rest/*", async (req, res) =>
    sendRestError(new TRPCError({ code: "NOT_FOUND" }), req, res)
  );
}
