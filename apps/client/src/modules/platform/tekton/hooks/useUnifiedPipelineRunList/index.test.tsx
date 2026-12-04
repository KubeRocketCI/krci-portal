import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { PipelineRun, TektonResult } from "@my-project/shared";
import React from "react";
import { createTestQueryClient } from "@/test/utils/query-client";
import { useUnifiedPipelineRunList } from "./index";

const mocks = vi.hoisted(() => ({
  getPipelineRunResults: vi.fn(),
  livePipelineRuns: [] as PipelineRun[],
}));

vi.mock("@/k8s/api/groups/Tekton/PipelineRun", () => ({
  usePipelineRunWatchList: () => ({ data: { array: mocks.livePipelineRuns }, isReady: true }),
}));

vi.mock("@/core/providers/trpc", () => ({
  useTRPCClient: () => ({ tektonResults: { getPipelineRunResults: { query: mocks.getPipelineRunResults } } }),
}));

vi.mock("@/k8s/store", () => ({
  useClusterStore: (selector: (state: { defaultNamespace: string; clusterName: string }) => unknown) =>
    selector({ defaultNamespace: "krci", clusterName: "kind-krci" }),
}));

const archivedResult: TektonResult = {
  uid: "run-1",
  name: "krci/results/run-1",
  create_time: "2026-10-01T10:00:00Z",
  update_time: "2026-10-01T10:05:00Z",
};

type Options = NonNullable<Parameters<typeof useUnifiedPipelineRunList>[0]>;

function renderUnifiedList(initialOptions: Options) {
  const queryClient = createTestQueryClient();
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook((options: Options) => useUnifiedPipelineRunList(options), {
    wrapper,
    initialProps: initialOptions,
  });
}

describe("useUnifiedPipelineRunList", () => {
  beforeEach(() => {
    mocks.livePipelineRuns = [];
    mocks.getPipelineRunResults.mockReset();
    mocks.getPipelineRunResults.mockResolvedValue({ results: [archivedResult], nextPageToken: "next" });
  });

  it("merges archived runs and exposes the next archive page", async () => {
    const { result } = renderUnifiedList({ status: "all" });

    await waitFor(() => expect(result.current.mergedPipelineRuns).toHaveLength(1));
    expect(result.current.historyQuery.hasNextPage).toBe(true);
  });

  it("shows the live run instead of an archived run with the same name", async () => {
    mocks.livePipelineRuns = [
      {
        apiVersion: "tekton.dev/v1",
        kind: "PipelineRun",
        metadata: { name: "run-1", namespace: "krci", uid: "live-uid", creationTimestamp: "2026-10-01T10:00:00Z" },
        spec: {},
      } as unknown as PipelineRun,
    ];

    const { result } = renderUnifiedList({});

    await waitFor(() => expect(mocks.getPipelineRunResults).toHaveBeenCalled());
    await waitFor(() => expect(result.current.isHistoryLoading).toBe(false));
    expect(result.current.mergedPipelineRuns.map((pr) => pr.metadata.uid)).toEqual(["live-uid"]);
  });

  it("drops cached history when switching to a status that has none", async () => {
    const { result, rerender } = renderUnifiedList({ status: "all" });
    await waitFor(() => expect(result.current.mergedPipelineRuns).toHaveLength(1));

    rerender({ status: "in-progress" });

    expect(result.current.mergedPipelineRuns).toHaveLength(0);
    expect(result.current.historyQuery.hasNextPage).toBe(false);
    expect(mocks.getPipelineRunResults).toHaveBeenCalledTimes(1);
  });

  it("queries history while the namespace filter includes the default namespace", async () => {
    const { result } = renderUnifiedList({ namespaces: ["krci", "dev"] });

    await waitFor(() => expect(result.current.mergedPipelineRuns).toHaveLength(1));
  });

  it("skips history when the namespace filter excludes the default namespace", async () => {
    const { result, rerender } = renderUnifiedList({});
    await waitFor(() => expect(result.current.mergedPipelineRuns).toHaveLength(1));

    rerender({ namespaces: ["dev"] });

    expect(result.current.mergedPipelineRuns).toHaveLength(0);
    expect(result.current.historyQuery.hasNextPage).toBe(false);
    expect(mocks.getPipelineRunResults).toHaveBeenCalledTimes(1);
  });

  it("disables history for an unsafe search term instead of widening the query", async () => {
    const { result } = renderUnifiedList({ searchTerm: "x' || true || '" });

    await waitFor(() => expect(result.current.isHistoryLoading).toBe(false));

    expect(result.current.mergedPipelineRuns).toHaveLength(0);
    expect(mocks.getPipelineRunResults).not.toHaveBeenCalled();
  });

  it("disables history for an unsafe pipeline type instead of throwing", async () => {
    const { result } = renderUnifiedList({ pipelineType: "x'y" });

    await waitFor(() => expect(result.current.isHistoryLoading).toBe(false));

    expect(result.current.mergedPipelineRuns).toHaveLength(0);
    expect(mocks.getPipelineRunResults).not.toHaveBeenCalled();
  });

  it("disables history for an unsafe codebase instead of throwing", async () => {
    const { result } = renderUnifiedList({ codebases: ["my-app", "x'y"] });

    await waitFor(() => expect(result.current.isHistoryLoading).toBe(false));

    expect(result.current.mergedPipelineRuns).toHaveLength(0);
    expect(mocks.getPipelineRunResults).not.toHaveBeenCalled();
  });

  it("queries history for an unsafe codebase of a payload pipeline type", async () => {
    const { result } = renderUnifiedList({ pipelineType: "deploy", codebases: ["x'y"] });

    await waitFor(() => expect(result.current.mergedPipelineRuns).toHaveLength(1));
    expect(mocks.getPipelineRunResults).toHaveBeenCalledWith(
      expect.objectContaining({ filter: expect.not.stringContaining("x'y") })
    );
  });

  it("disables history for an unsafe label value instead of throwing", async () => {
    const { result } = renderUnifiedList({ labels: { "tekton.dev/pipeline": "x'y" } });

    await waitFor(() => expect(result.current.isHistoryLoading).toBe(false));

    expect(result.current.mergedPipelineRuns).toHaveLength(0);
    expect(mocks.getPipelineRunResults).not.toHaveBeenCalled();
  });

  it("queries history with the pipeline type and codebase filters for safe values", async () => {
    const { result } = renderUnifiedList({ pipelineType: "build", codebases: ["my-app"] });

    await waitFor(() => expect(result.current.mergedPipelineRuns).toHaveLength(1));
    expect(mocks.getPipelineRunResults).toHaveBeenCalledWith(
      expect.objectContaining({
        filter: expect.stringMatching(/pipelinetype"\] == 'build'.*codebase"\] == 'my-app'/),
      })
    );
  });

  it("queries history and builds a name filter for a safe search term", async () => {
    const { result } = renderUnifiedList({ searchTerm: "my-build" });

    await waitFor(() => expect(result.current.mergedPipelineRuns).toHaveLength(1));
    expect(mocks.getPipelineRunResults).toHaveBeenCalledWith(
      expect.objectContaining({ filter: expect.stringContaining("my-build") })
    );
  });
});
