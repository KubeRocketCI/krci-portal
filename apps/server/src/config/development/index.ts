import { DBSessionStore } from "@/clients/db-session-store";
import { DBNotificationsStore } from "@/clients/db-notifications-store";
import {
  appRouter,
  type AppRouter,
  type CustomSession,
  createContext,
  createAgentSubstrateSource,
  TektonReviewRunSource,
} from "@my-project/trpc";
import FastifyCookie from "@fastify/cookie";
import FastifyCors from "@fastify/cors";
import FastifySession from "@fastify/session";
import FastifyWebsocket from "@fastify/websocket";
import {
  fastifyTRPCPlugin,
  FastifyTRPCPluginOptions,
} from "@trpc/server/adapters/fastify";
import Fastify, { FastifyInstance, FastifyRequest } from "fastify";
import { IncomingMessage } from "http";
import {
  genRequestId,
  logTRPCError,
  registerServerErrors,
} from "../serverErrors.js";
import { ROUTER_OPTIONS } from "../routerOptions.js";
import { maskEnvValue } from "../env-utils";
import { registerOpenApi } from "../openapi";
import { registerInternalEventsRoute } from "../internalEvents";
import { registerNoStore } from "../noStore";
import { registerWebSocketOriginCheck } from "../webSocketOrigin";

export class LocalFastifyServer {
  fastify: FastifyInstance;

  constructor() {
    // OIDC_* vars are intentionally NOT required: the portal supports OIDC-less
    // (Service Account token only) deployments. When OIDC is unset, OIDC login
    // controls are hidden client-side and SA-token login is used instead.
    LocalFastifyServer.validateRequiredEnv([
      "API_PREFIX",
      "SERVER_SECRET",
      "SERVER_PORT",
      "PORTAL_URL",
      "TEKTON_RESULTS_URL",
    ]);

    this.fastify = Fastify({
      genReqId: genRequestId,
      // A 5xx response carries the status phrase only; its error is on this log.
      logger: { level: "error" },
      routerOptions: ROUTER_OPTIONS,
      // Same Node `server.requestTimeout` as production.
      requestTimeout: 30_000,
    });
  }

  static validateRequiredEnv(keys: string[]) {
    for (const key of keys) {
      const value = process.env[key];
      console.log(`${key}: ${maskEnvValue(key, value)}`);
      if (!value) {
        throw new Error(`Missing required ${key} environment variable`);
      }
    }
  }

  private registerPlugins() {
    registerServerErrors(this.fastify);
    const sessionStore = new DBSessionStore();
    const notificationsStore = new DBNotificationsStore();
    notificationsStore.cleanup();
    const agentSubstrateSource = createAgentSubstrateSource(process.env);
    const reviewRunSource = new TektonReviewRunSource();

    if (process.env.NODE_ENV === "development") {
      sessionStore.clearAllSessions();
      console.log("🧹 Cleared all sessions for development");
    }

    this.fastify.register(FastifyCors, {
      origin: process.env.PORTAL_URL,
      credentials: true,
    });

    this.fastify.register(FastifyWebsocket, {
      prefix: process.env.API_PREFIX,
    });
    this.fastify.register(FastifyCookie, {
      secret: process.env.SERVER_SECRET,
      parseOptions: {},
    });
    this.fastify.register(FastifySession, {
      secret: process.env.SERVER_SECRET!,
      store: sessionStore,
      cookie: {
        secure: "auto",
        httpOnly: true,
        maxAge: 1000 * 60 * 60 * 24,
        sameSite: "lax",
      },
      saveUninitialized: false,
    });

    registerInternalEventsRoute(this.fastify, { notificationsStore });

    registerOpenApi(this.fastify, {
      sessionStore,
      notificationsStore,
      oidcConfig: {
        issuerURL: process.env.OIDC_ISSUER_URL ?? "",
        clientID: process.env.OIDC_CLIENT_ID ?? "",
        clientSecret: process.env.OIDC_CLIENT_SECRET ?? "",
        scope: process.env.OIDC_SCOPE ?? "",
        codeChallengeMethod: process.env.OIDC_CODE_CHALLENGE_METHOD ?? "",
      },
      portalUrl: process.env.PORTAL_URL!,
    });

    this.fastify.register((trpcScope) => {
      const REQS = new WeakMap<
        FastifyRequest | IncomingMessage,
        FastifyRequest
      >();

      trpcScope.addHook("onRequest", async (req) => {
        // associate each raw IncomingMessage (req.raw) with
        // the original IncomingMessage
        REQS.set(req.raw, req);
      });
      registerNoStore(trpcScope);
      registerWebSocketOriginCheck(trpcScope, process.env.PORTAL_URL!);

      trpcScope.register(fastifyTRPCPlugin, {
        prefix: process.env.API_PREFIX,
        useWSS: true,
        trpcOptions: {
          router: appRouter,
          onError: logTRPCError(this.fastify.log),
          createContext: ({ req, res }) => {
            const realReq = REQS.get(req.raw ?? req);
            const session = realReq?.session as CustomSession;

            return createContext({
              req: realReq as FastifyRequest,
              res,
              session,
              sessionStore,
              notificationsStore,
              agentSubstrateSource,
              reviewRunSource,
              oidcConfig: {
                issuerURL: process.env.OIDC_ISSUER_URL ?? "",
                clientID: process.env.OIDC_CLIENT_ID ?? "",
                clientSecret: process.env.OIDC_CLIENT_SECRET ?? "",
                scope: process.env.OIDC_SCOPE ?? "",
                codeChallengeMethod:
                  process.env.OIDC_CODE_CHALLENGE_METHOD ?? "",
              },
              portalUrl: process.env.PORTAL_URL!,
            });
          },
          // keepAlive must be inside trpcOptions — the Fastify adapter reads it from here at runtime.
          keepAlive: { enabled: true, pingMs: 30000, pongWaitMs: 90000 },
        } as FastifyTRPCPluginOptions<AppRouter>["trpcOptions"],
      });
    });

    this.fastify.addHook("onClose", (instance, done) => {
      sessionStore.cleanup();
      notificationsStore.cleanup();
      done();
    });
  }

  async start() {
    try {
      this.registerPlugins();
      this.fastify.listen(
        {
          port: Number(process.env.SERVER_PORT),
        },
        (error, address) => {
          if (error) {
            console.error("Fastify listen error", error);
          }
          console.log(`🚀 Server running at ${address}`);
        }
      );
    } catch (err) {
      console.error("Error starting server:", err);
      process.exit(1);
    }
  }
}
