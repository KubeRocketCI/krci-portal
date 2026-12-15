import fs from "node:fs";
import {
  appRouter,
  buildOpenApiDocument,
  createCaller,
  createContext,
  ROUTES_WITHOUT_PROCEDURE_FILE,
  type CustomSession,
  type OpenApiFragment,
  type RouterInput,
} from "@my-project/trpc";
import { fromMonorepoRoot } from "@/paths";
import type { INotificationsStore, ISessionStore } from "@my-project/shared";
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

/**
 * Registers REST endpoints that proxy to tRPC procedures via createCaller.
 *
 * Why hand-written routes instead of fastifyTRPCOpenApiPlugin?
 * The built-in Fastify adapter from trpc-to-openapi@2.4.0 is incompatible
 * with @trpc/server@11.x — it passes Fastify request objects where tRPC
 * expects Node.js IncomingMessage, causing "req.once is not a function"
 * crashes. createCaller is tRPC's first-party server-side caller and
 * invokes procedures in-process without any adapter layer.
 *
 * TODO: replace all hand-written routes below with a single
 * fastify.register(fastifyTRPCOpenApiPlugin, ...) call once trpc-to-openapi
 * ships tRPC v11 support. The REST contract (paths, methods, JSON shapes)
 * must stay the same. Track: https://github.com/mcampa/trpc-to-openapi/issues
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
    return createCaller(ctx, { signal: req.signal });
  }

  // ---------------------------------------------------------------------------
  // Configuration
  // ---------------------------------------------------------------------------

  registerProcedureRoute(fastify, {
    router: appRouter,
    path: "config.oidc",
    buildCaller,
  });

  registerProcedureRoute(fastify, {
    router: appRouter,
    path: "config.get",
    buildCaller,
  });

  // ---------------------------------------------------------------------------
  // Kubernetes resources
  // ---------------------------------------------------------------------------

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
  // PipelineRun
  // ---------------------------------------------------------------------------

  registerProcedureRoute(fastify, {
    router: appRouter,
    path: "pipelineRun.start",
    buildCaller,
  });

  registerProcedureRoute(fastify, {
    router: appRouter,
    path: "pipelineRun.build",
    buildCaller,
  });

  registerProcedureRoute(fastify, {
    router: appRouter,
    path: "pipelineRun.update",
    buildCaller,
  });

  registerProcedureRoute(fastify, {
    router: appRouter,
    path: "pipelineRun.get",
    buildCaller,
  });

  registerProcedureRoute(fastify, {
    router: appRouter,
    path: "pipelineRun.list",
    buildCaller,
  });

  registerProcedureRoute(fastify, {
    router: appRouter,
    path: "pipelineRun.logs",
    buildCaller,
  });

  // ---------------------------------------------------------------------------
  // Projects
  // ---------------------------------------------------------------------------

  registerProcedureRoute(fastify, {
    router: appRouter,
    path: "project.list",
    buildCaller,
  });

  registerProcedureRoute(fastify, {
    router: appRouter,
    path: "project.get",
    buildCaller,
  });

  registerProcedureRoute(fastify, {
    router: appRouter,
    path: "branch.list",
    buildCaller,
  });

  registerProcedureRoute(fastify, {
    router: appRouter,
    path: "branch.get",
    buildCaller,
  });

  // ---------------------------------------------------------------------------
  // Deployments
  // ---------------------------------------------------------------------------

  registerProcedureRoute(fastify, {
    router: appRouter,
    path: "deployment.list",
    buildCaller,
  });

  registerProcedureRoute(fastify, {
    router: appRouter,
    path: "deployment.get",
    buildCaller,
  });

  registerProcedureRoute(fastify, {
    router: appRouter,
    path: "environment.list",
    buildCaller,
  });

  registerProcedureRoute(fastify, {
    router: appRouter,
    path: "environment.get",
    buildCaller,
  });

  // ---------------------------------------------------------------------------
  // SonarQube
  // ---------------------------------------------------------------------------

  for (const path of [
    "sonarqube.getProjects",
    "sonarqube.getProject",
    "sonarqube.getQualityGateDetails",
    "sonarqube.getProjectIssues",
  ] as const) {
    registerProcedureRoute(fastify, { router: appRouter, path, buildCaller });
  }

  // ---------------------------------------------------------------------------
  // Dependency-Track
  // ---------------------------------------------------------------------------

  for (const path of [
    "sca.list",
    "sca.get",
    "sca.components",
    "sca.findings",
  ] as const) {
    registerProcedureRoute(fastify, { router: appRouter, path, buildCaller });
  }

  // ---------------------------------------------------------------------------
  // OpenAPI spec (development only)
  // ---------------------------------------------------------------------------

  if (process.env.NODE_ENV !== "production") {
    const openApiDocument = buildOpenApiDocument(
      JSON.parse(
        fs.readFileSync(
          fromMonorepoRoot(
            "packages",
            "trpc",
            "api",
            ROUTES_WITHOUT_PROCEDURE_FILE
          ),
          "utf8"
        )
      ) as OpenApiFragment
    );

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
