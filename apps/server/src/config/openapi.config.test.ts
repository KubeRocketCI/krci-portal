import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONTRACT_VERSION } from "@my-project/trpc";
import { readCommittedDocument } from "./__fixtures__/committedDocument.js";
import {
  createRestTestApp,
  type RestErrorBody,
} from "./__fixtures__/restTestApp.js";

let app: FastifyInstance;

beforeEach(async () => {
  vi.stubEnv("DEFAULT_CLUSTER_NAME", "main");
  vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "team-a");
  vi.stubEnv("SONAR_WEB_URL", "https://sonar.example.com");
  vi.stubEnv("DEPENDENCY_TRACK_WEB_URL", "https://dt.example.com");
  ({ app } = await createRestTestApp("warn"));
});

afterEach(async () => {
  await app.close();
  vi.unstubAllEnvs();
});

describe("GET /rest/v1/config", () => {
  it("gives the configuration and the contract version", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/rest/v1/config",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      clusterName: "main",
      defaultNamespace: "team-a",
      sonarWebUrl: "https://sonar.example.com",
      dependencyTrackWebUrl: "https://dt.example.com",
      contractVersion: CONTRACT_VERSION,
    });
  });

  it("gives the contract version of the committed contract document", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/rest/v1/config",
    });

    expect(response.json<{ contractVersion: string }>().contractVersion).toBe(
      readCommittedDocument().info.version
    );
  });

  it("gives 401 unauthenticated with the request id to a request with no session and no token", async () => {
    await app.close();
    ({ app } = await createRestTestApp("warn", null));

    const response = await app.inject({
      method: "GET",
      url: "/rest/v1/config",
    });

    expect(response.statusCode).toBe(401);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      code: "UNAUTHORIZED",
      reason: "unauthenticated",
    });
    expect(response.headers["x-request-id"]).toEqual(expect.any(String));
    expect(response.body).not.toContain("contractVersion");
  });
});

describe("GET /rest/v1/config/oidc", () => {
  it("gives the issuer and the enabled flag to a request with a session", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/rest/v1/config/oidc",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      oidcIssuerUrl: "https://oidc.example.com",
      oidcEnabled: true,
    });
  });

  it("gives the same answer to a request with no session and no token", async () => {
    await app.close();
    ({ app } = await createRestTestApp("warn", null));

    const response = await app.inject({
      method: "GET",
      url: "/rest/v1/config/oidc",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      oidcIssuerUrl: "https://oidc.example.com",
      oidcEnabled: true,
    });
  });
});
