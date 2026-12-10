import { createMockedContext } from "../../../../__mocks__/context.js";
import { createCaller } from "../../../../routers/index.js";
import { afterEach, beforeEach, describe, expect, it, vi, Mock } from "vitest";
import { K8sClient } from "../../../../clients/k8s/index.js";
import { makeJwt } from "../../../../__mocks__/token.js";

vi.mock("../../../../clients/k8s/index.js", () => ({
  K8sClient: vi.fn(),
}));

describe("k8s.getKubeConfig", () => {
  let mockContext: ReturnType<typeof createMockedContext>;
  let mockListResource: Mock;

  beforeEach(() => {
    mockContext = createMockedContext();
    mockListResource = vi.fn();
    (K8sClient as unknown as Mock).mockImplementation(function () {
      return {
        KubeConfig: {
          getCurrentCluster: () => ({
            name: "test-cluster",
            server: "https://api.example.com",
            caData: "Y2EtZGF0YQ==",
          }),
          getCurrentUser: () => ({
            token: "user-token",
          }),
        },
        listResource: mockListResource,
      };
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("should throw when KubeConfig is not initialized", async () => {
    (K8sClient as unknown as Mock).mockImplementation(function () {
      return { KubeConfig: null };
    });

    mockContext.session.user = {
      ...mockContext.session.user,
      secret: { accessToken: "token", accessTokenExpiresAt: 0 },
    } as any;

    mockListResource.mockResolvedValueOnce({
      items: [
        {
          metadata: { name: "krci-config" },
          data: { api_cluster_endpoint: "https://api.cluster.svc" },
        },
      ],
    });

    const caller = createCaller(mockContext);
    await expect(caller.k8s.kubeconfig({ namespace: "default" })).rejects.toThrow();
  });

  it("should return kube config when client is initialized", async () => {
    mockContext.session.user = {
      data: { email: "user@example.com" },
      secret: { idToken: "token", accessToken: "token", accessTokenExpiresAt: 0 },
    } as any;
    mockListResource.mockResolvedValueOnce({
      items: [
        {
          metadata: { name: "krci-config" },
          data: { api_cluster_endpoint: "https://api.cluster.svc" },
        },
      ],
    });

    const caller = createCaller(mockContext);
    const result = await caller.k8s.kubeconfig({ namespace: "default" });

    expect(result.config).toBeDefined();
    expect(result.config.clusters).toHaveLength(1);
    expect(result.config.clusters[0].cluster.server).toBe("https://api.cluster.svc");
    expect(result.config["current-context"]).toBe("test-cluster");
  });

  describe("token and its expiry time", () => {
    const idTokenExp = 2_000_000_000;
    const accessTokenExp = 2_000_003_600;

    const callWithSession = async (idToken: string) => {
      mockContext.session.user = {
        data: { email: "user@example.com" },
        secret: {
          idToken,
          idTokenExpiresAt: Date.now() + 60_000,
          accessToken: makeJwt({ exp: accessTokenExp }),
          accessTokenExpiresAt: accessTokenExp * 1000,
          refreshToken: "",
        },
      } as any;
      mockListResource.mockResolvedValueOnce({
        items: [{ metadata: { name: "krci-config" }, data: { api_cluster_endpoint: "https://api.cluster.svc" } }],
      });
      return createCaller(mockContext).k8s.kubeconfig({ namespace: "default" });
    };

    it("gives the session ID token and the exp claim of that token", async () => {
      const idToken = makeJwt({ exp: idTokenExp });

      const result = await callWithSession(idToken);

      expect(result.config.users[0].user.token).toBe(idToken);
      expect(result.tokenExpiresAt).toBe(2_000_000_000_000);
    });

    it("gives no expiry time for a token with no exp claim", async () => {
      const result = await callWithSession(makeJwt({ sub: "system:serviceaccount:krci:ci" }));

      expect(result.tokenExpiresAt).toBeNull();
    });

    it("gives no expiry time for a token that is not a JWT", async () => {
      const result = await callWithSession("opaque-token");

      expect(result.config.users[0].user.token).toBe("opaque-token");
      expect(result.tokenExpiresAt).toBeNull();
    });
  });
});
