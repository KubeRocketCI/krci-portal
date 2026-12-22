import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ReactFlowProvider } from "@xyflow/react";
import type { TaskRun } from "@my-project/shared";
import { describe, expect, it, vi } from "vitest";
import { PipelineRunTaskNode } from "./PipelineRunTaskNode";

vi.mock("@/modules/platform/tekton/pages/pipelinerun-details/hooks/usePipelineTaskSpec", () => ({
  usePipelineTaskSpec: () => ({ taskSpec: undefined, isLoading: false, isUnavailable: false }),
}));
vi.mock("@xyflow/react", async (importActual) => ({
  ...(await importActual<object>()),
  Handle: () => null,
}));

const STARTED_AT = "2025-01-01T00:00:00Z";

describe("PipelineRunTaskNode tooltip", () => {
  it("shows the running icon only for the step that works", async () => {
    const taskRun = {
      metadata: { name: "run-build" },
      status: {
        steps: [
          { name: "compile", running: { startedAt: STARTED_AT } },
          { name: "push", running: { startedAt: STARTED_AT } },
        ],
      },
    } as unknown as TaskRun;

    render(
      <ReactFlowProvider>
        <PipelineRunTaskNode
          data={{
            name: "build",
            namespace: "krci",
            pipelineRunName: "run",
            pipelineTask: { name: "build" },
            taskRun,
          }}
        />
      </ReactFlowProvider>
    );
    await userEvent.hover(screen.getByText("build"));

    const tooltip = within(await screen.findByRole("tooltip"));
    const iconOf = (step: string) => tooltip.getByText(step).parentElement!.querySelector("svg");
    expect(iconOf("compile")).toHaveClass("lucide-loader-circle");
    expect(iconOf("push")).toHaveClass("lucide-clock");
  });
});
