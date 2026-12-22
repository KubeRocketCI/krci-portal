import { render, screen } from "@testing-library/react";
import type { TaskRun } from "@my-project/shared";
import { describe, expect, it, vi } from "vitest";
import { useUnifiedStepTabs } from "./useUnifiedStepTabs";

vi.mock("../../../../../providers/PipelineRun/hooks", () => ({
  usePipelineRunContext: () => ({ source: "live", resultUid: undefined, pipelineRun: undefined }),
}));
vi.mock("../../../../../../../components/UnifiedTaskRunLogs", () => ({ UnifiedTaskRunLogs: () => null }));
vi.mock("@/core/components/CodeEditor", () => ({ default: () => null }));

const STARTED_AT = "2025-01-01T00:00:00Z";

const taskRun = {
  metadata: { name: "run-build" },
  status: {
    steps: [
      { name: "compile", running: { startedAt: STARTED_AT } },
      { name: "push", running: { startedAt: STARTED_AT } },
    ],
  },
} as unknown as TaskRun;

function DetailsTab({ stepName }: { stepName: string }) {
  const tabs = useUnifiedStepTabs({
    taskRun,
    isWaiting: false,
    taskSpec: undefined,
    stepName,
    taskName: "build",
  });
  return tabs.find(({ label }) => label === "Details")?.component;
}

describe("useUnifiedStepTabs Details tab", () => {
  it("shows the label Running for the step that works", () => {
    render(<DetailsTab stepName="compile" />);

    expect(screen.getByText("Running")).toBeInTheDocument();
    expect(screen.getByText(/^Duration:/)).toBeInTheDocument();
  });

  it("shows the label Waiting for a step that waits for the previous step", () => {
    const { container } = render(<DetailsTab stepName="push" />);

    expect(container.querySelector(".lucide-loader-circle")).toBeNull();
    expect(screen.getByText("Waiting")).toBeInTheDocument();
    expect(screen.queryByText(/^Duration:/)).toBeNull();
  });
});
