import { afterEach, beforeEach, describe, expect, it, Mock, vi } from "vitest";
import { K8sApiError } from "@my-project/shared";
import { createMockedContext } from "../../../../../__mocks__/context.js";
import { K8sClient } from "../../../../../clients/k8s/index.js";
import { createCaller } from "../../../../../routers/index.js";

vi.mock("../../../../../clients/k8s/index.js", () => ({
  K8sClient: vi.fn(),
}));

const input = { clusterName: "test-cluster" };

const gitServerDocument = (specProperties: Record<string, object>) => ({
  openapi: "3.0.0",
  components: {
    schemas: {
      "com.epam.edp.v2.v1.Codebase": { type: "object", properties: { spec: { type: "object", properties: {} } } },
      "com.epam.edp.v2.v1.GitServer": {
        type: "object",
        properties: { spec: { type: "object", properties: specProperties } },
      },
    },
  },
});

const sshProperties = {
  gitHost: { type: "string" },
  httpsPort: { type: "integer" },
  nameSshKeySecret: { type: "string" },
  sshPort: { type: "integer" },
};

describe("k8sGitServerSecretRefSupportProcedure", () => {
  let mockContext: ReturnType<typeof createMockedContext>;
  let mockFetchOpenApiV3Document: Mock;

  beforeEach(() => {
    mockContext = createMockedContext();
    mockFetchOpenApiV3Document = vi.fn();

    (K8sClient as unknown as Mock).mockImplementation(function () {
      return { fetchOpenApiV3Document: mockFetchOpenApiV3Document };
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("reports secretRef when the GitServer schema of the cluster has the field", async () => {
    mockFetchOpenApiV3Document.mockResolvedValue(
      gitServerDocument({
        ...sshProperties,
        secretRef: { type: "object", required: ["name"], properties: { name: { type: "string" } } },
      })
    );

    const result = await createCaller(mockContext).k8s.gitServerSecretRefSupport(input);

    expect(mockFetchOpenApiV3Document).toHaveBeenCalledWith("v2.edp.epam.com", "v1");
    expect(result).toEqual({ secretRef: true });
  });

  it("reports no secretRef when the GitServer schema has no such field", async () => {
    mockFetchOpenApiV3Document.mockResolvedValue(gitServerDocument(sshProperties));

    await expect(createCaller(mockContext).k8s.gitServerSecretRefSupport(input)).resolves.toEqual({
      secretRef: false,
    });
  });

  it.each([
    ["a denied read", new K8sApiError(403, "Forbidden", "")],
    ["an absent group", new K8sApiError(404, "Not Found", "")],
  ])("reports no secretRef for %s, with no error", async (_label, error) => {
    mockFetchOpenApiV3Document.mockRejectedValue(error);

    await expect(createCaller(mockContext).k8s.gitServerSecretRefSupport(input)).resolves.toEqual({
      secretRef: false,
    });
  });

  it.each([
    ["an API server fault", new K8sApiError(503, "Service Unavailable", "")],
    ["a network fault", new Error("connect ECONNREFUSED")],
  ])("gives no answer for %s: the next read can succeed", async (_label, error) => {
    mockFetchOpenApiV3Document.mockRejectedValue(error);

    await expect(createCaller(mockContext).k8s.gitServerSecretRefSupport(input)).rejects.toMatchObject({
      code: expect.stringMatching(/INTERNAL_SERVER_ERROR|SERVICE_UNAVAILABLE/),
    });
  });

  it("reports no secretRef for a body that is not an OpenAPI document", async () => {
    mockFetchOpenApiV3Document.mockResolvedValue("<html>");

    await expect(createCaller(mockContext).k8s.gitServerSecretRefSupport(input)).resolves.toEqual({
      secretRef: false,
    });
  });
});
