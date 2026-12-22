import { act, render, screen } from "@testing-library/react";
import { createMockPipelineRun } from "@my-project/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RecentPipelineActivity } from ".";

vi.mock("@/core/router", () => ({ router: { navigate: vi.fn() } }));
vi.mock("@tanstack/react-router", async (importActual) => ({
  ...(await importActual<object>()),
  Link: ({ children }: { children: React.ReactNode }) => children,
}));

const runs = vi.hoisted(() => ({ array: [] as unknown[] }));
vi.mock("@/k8s/api/groups/Tekton/PipelineRun", () => ({
  usePipelineRunWatchList: () => ({ data: runs, query: { data: {}, isFetching: false } }),
}));

describe("RecentPipelineActivity durations", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2025-01-01T00:01:05Z") });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("grow for a running PipelineRun without new data", () => {
    runs.array = [
      createMockPipelineRun({
        name: "build-1",
        pipelineType: "build",
        status: "running",
        startTime: "2025-01-01T00:00:00Z",
      }),
    ];
    render(<RecentPipelineActivity />);
    expect(screen.getByText("1m 5s")).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(10_000));

    expect(screen.getByText("1m 15s")).toBeInTheDocument();
  });

  it("shows a dash for a PipelineRun with no start time", () => {
    const pending = createMockPipelineRun({ name: "build-2", pipelineType: "build", status: "pending" });
    delete pending.status!.startTime;
    runs.array = [pending];
    render(<RecentPipelineActivity />);

    expect(screen.getByText("-")).toBeInTheDocument();
  });
});
