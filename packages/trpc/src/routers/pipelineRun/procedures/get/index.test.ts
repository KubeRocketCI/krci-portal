import { K8sApiError } from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { K8sClient } from "../../../../clients/k8s/index.js";
import { createMockedContext } from "../../../../__mocks__/context.js";
import { createCaller } from "../../../../routers/index.js";

vi.mock("../../../../clients/k8s/index.js", () => ({
  K8sClient: vi.fn(),
}));

const runHistory = vi.hoisted(() => ({ listRecords: vi.fn() }));

vi.mock("../../../../clients/tektonResults/index.js", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createTektonResultsClient: () => runHistory,
}));

const UPSTREAM_BODY =
  '{"kind":"Status","message":"pipelineruns.tekton.dev is forbidden: User system:serviceaccount:x"}';

describe("pipelineRun.get through tRPC", () => {
  let getResource: Mock;

  beforeEach(() => {
    runHistory.listRecords.mockResolvedValue({ records: [], next_page_token: "" });
    getResource = vi.fn();
    (K8sClient as unknown as Mock).mockImplementation(function () {
      return { KubeConfig: {}, getResource, listResource: vi.fn() };
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("sends the public text of permission_denied, not the Kubernetes response body", async () => {
    getResource.mockRejectedValue(new K8sApiError(403, "Forbidden", UPSTREAM_BODY));

    const error = await createCaller(createMockedContext())
      .pipelineRun.get({ name: "build-my-app-main-x1", namespace: "edp" })
      .catch((caught: unknown) => caught as Error);

    expect(error.message).toBe(
      "The Caller has no permission to get PipelineRuns in the namespace edp. " +
        "A platform administrator gives this permission. A call with the same token fails."
    );
    expect(error.message).not.toContain("system:serviceaccount");
  });

  it("sends the status phrase for a Kubernetes error with no tag", async () => {
    getResource.mockRejectedValue(new K8sApiError(422, "Unprocessable Entity", UPSTREAM_BODY));

    const error = await createCaller(createMockedContext())
      .pipelineRun.get({ name: "build-my-app-main-x1", namespace: "edp" })
      .catch((caught: unknown) => caught as Error);

    expect(error.message).toBe("Unprocessable Entity");
  });

  it("sends the status phrase for a client error of the run history with no tag", async () => {
    getResource.mockRejectedValue(new K8sApiError(404, "Not Found", ""));
    runHistory.listRecords.mockRejectedValue(
      new TRPCError({
        code: "CONFLICT",
        message: "http://tekton-results-api-service.tekton-pipelines.svc:8080 answered 409",
      })
    );

    const error = await createCaller(createMockedContext())
      .pipelineRun.get({ name: "build-my-app-main-x1", namespace: "edp" })
      .catch((caught: unknown) => caught as Error);

    expect(error.message).toBe("Conflict");
  });
});
