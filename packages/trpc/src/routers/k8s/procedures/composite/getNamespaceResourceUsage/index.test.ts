import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { createMockedContext } from "../../../../../__mocks__/context.js";
import { K8sClient } from "../../../../../clients/k8s/index.js";
import { createCaller } from "../../../../../routers/index.js";

vi.mock("../../../../../clients/k8s/index.js", () => ({ K8sClient: vi.fn() }));

describe("k8s.getNamespaceResourceUsage", () => {
  let mockContext: ReturnType<typeof createMockedContext>;
  let fetchApiPath: Mock;

  beforeEach(() => {
    mockContext = createMockedContext();
    fetchApiPath = vi.fn().mockResolvedValue({
      items: [
        {
          metadata: { name: "small", namespace: "edp" },
          containers: [{ name: "c", usage: { cpu: "100m", memory: "64Mi" } }],
        },
        {
          metadata: { name: "big", namespace: "edp" },
          containers: [{ name: "c", usage: { cpu: "1", memory: "1Gi" } }],
        },
      ],
    });
    (K8sClient as unknown as Mock).mockImplementation(function () {
      return { KubeConfig: {}, fetchApiPath };
    });
  });

  afterEach(() => vi.clearAllMocks());

  it("reads the pod metrics of the namespace and sums them", async () => {
    const result = await createCaller(mockContext).k8s.getNamespaceResourceUsage({
      clusterName: "test-cluster",
      namespace: "edp",
    });

    expect(fetchApiPath).toHaveBeenCalledWith("/apis/metrics.k8s.io/v1beta1/namespaces/edp/pods");
    expect(result).toMatchObject({ totalCpuCores: 1.1, totalMemoryMi: 1088, podCount: 2 });
    expect(result.topPods.map(({ name }) => name)).toEqual(["big", "small"]);
  });

  it.each(["..", "../kube-system", "edp/pods/x", "edp?watch=1", "%2e%2e", ""])(
    "refuses the namespace %j with no request",
    async (namespace) => {
      await expect(
        createCaller(mockContext).k8s.getNamespaceResourceUsage({ clusterName: "test-cluster", namespace })
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });

      expect(fetchApiPath).not.toHaveBeenCalled();
    }
  );
});
