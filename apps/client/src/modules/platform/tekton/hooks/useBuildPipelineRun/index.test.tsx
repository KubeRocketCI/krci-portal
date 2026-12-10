import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useTRPCClient } from "@/core/providers/trpc";
import { showToast } from "@/core/components/Snackbar";
import { createTestQueryClient } from "@/test/utils";
import { PATH_PIPELINERUN_DETAILS_FULL } from "@/modules/platform/tekton/pages/pipelinerun-details/route";
import { useBuildPipelineRun } from "./index";

const { mockTrpcClient } = vi.hoisted(() => ({
  mockTrpcClient: { pipelineRun: { build: { mutate: vi.fn() } } },
}));

vi.mock("@/core/providers/trpc", () => ({
  useTRPCClient: vi.fn(),
}));

vi.mock("@/k8s/store", () => {
  const state = { clusterName: "main", defaultNamespace: "edp" };
  return {
    useClusterStore: Object.assign(
      vi.fn((selector?: (s: typeof state) => unknown) => (selector ? selector(state) : state)),
      { getState: vi.fn(() => state) }
    ),
  };
});

vi.mock("@/core/components/Snackbar", () => ({
  showToast: vi.fn(() => "toast-1"),
  dismissToast: vi.fn(),
}));

const BUILD_IN_PROGRESS =
  "A build of this Branch is in progress: the PipelineRun build-my-app-main-x7k2q in the namespace edp. " +
  "Start a new build after this PipelineRun ends.";

const created = (name: string) => ({
  kind: "created",
  row: {},
  pipelineRun: { name, namespace: "edp" },
});

function renderUseBuildPipelineRun() {
  const queryClient = createTestQueryClient();
  return renderHook(() => useBuildPipelineRun(), {
    wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
  });
}

describe("useBuildPipelineRun", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useTRPCClient).mockReturnValue(mockTrpcClient as never);
  });

  it("starts the build through the build procedure with project and links the new PipelineRun", async () => {
    mockTrpcClient.pipelineRun.build.mutate.mockResolvedValue(created("build-my-app-feature-login-x7k2q"));
    const { result } = renderUseBuildPipelineRun();

    await act(() => result.current.build({ namespace: "edp", project: "my-app", branch: "feature/login" }));

    expect(mockTrpcClient.pipelineRun.build.mutate).toHaveBeenCalledWith({
      namespace: "edp",
      project: "my-app",
      branch: "feature/login",
    });
    expect(showToast).toHaveBeenLastCalledWith(
      "PipelineRun build-my-app-feature-login-x7k2q has been created",
      "success",
      expect.objectContaining({
        id: "toast-1",
        route: {
          to: PATH_PIPELINERUN_DETAILS_FULL,
          params: { clusterName: "main", namespace: "edp", name: "build-my-app-feature-login-x7k2q" },
        },
      })
    );
  });

  it("shows the message of the build procedure when a build is in progress", async () => {
    mockTrpcClient.pipelineRun.build.mutate.mockRejectedValue(new TRPCClientError(BUILD_IN_PROGRESS));
    const { result } = renderUseBuildPipelineRun();

    let output: unknown = "unset";
    await act(async () => {
      output = await result.current.build({ namespace: "edp", project: "my-app", branch: "main" });
    });

    expect(output).toBeUndefined();
    expect(showToast).toHaveBeenLastCalledWith(
      "Failed to start a build of main",
      "error",
      expect.objectContaining({ id: "toast-1", description: BUILD_IN_PROGRESS })
    );
  });

  it("an answer with no created PipelineRun gives the error toast", async () => {
    mockTrpcClient.pipelineRun.build.mutate.mockResolvedValue({ kind: "dryRun", manifest: {} });
    const { result } = renderUseBuildPipelineRun();

    let output: unknown = "unset";
    await act(async () => {
      output = await result.current.build({ namespace: "edp", project: "my-app", branch: "main" });
    });

    expect(output).toBeUndefined();
    expect(showToast).toHaveBeenLastCalledWith(
      "Failed to start a build of main",
      "error",
      expect.objectContaining({ description: "The build procedure created no PipelineRun." })
    );
  });

  it("is pending until the build procedure answers", async () => {
    let answer: (value: unknown) => void = () => {};
    mockTrpcClient.pipelineRun.build.mutate.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result } = renderUseBuildPipelineRun();

    act(() => {
      void result.current.build({ namespace: "edp", project: "my-app", branch: "main" });
    });
    await waitFor(() => expect(result.current.isPending).toBe(true));

    await act(async () => answer(created("build-my-app-main-x7k2q")));
    await waitFor(() => expect(result.current.isPending).toBe(false));
  });
});
