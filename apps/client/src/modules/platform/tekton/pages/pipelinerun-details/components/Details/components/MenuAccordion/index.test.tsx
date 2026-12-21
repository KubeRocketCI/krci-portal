import { act, render, screen } from "@testing-library/react";
import type { TaskRun } from "@my-project/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PipelineRunTaskData } from "@/modules/platform/tekton/pages/pipelinerun-details/hooks/types";
import { MenuAccordionView } from ".";

vi.mock("@/modules/platform/tekton/pages/pipelinerun-details/hooks/usePipelineTaskSpec", () => ({
  usePipelineTaskSpec: () => ({ taskSpec: undefined, isLoading: false, isUnavailable: false }),
  usePrefetchPipelineTaskSpec: () => vi.fn(),
}));

const TASK_STARTED_AT = "2025-01-01T00:00:00Z";
const INIT_FINISHED_AT = "2025-01-01T00:00:31Z";
const TEST_FINISHED_AT = "2025-01-01T00:05:49Z";

const createTaskRun = () =>
  ({
    metadata: { name: "run-build" },
    status: {
      startTime: TASK_STARTED_AT,
      conditions: [{ type: "Succeeded", status: "Unknown", reason: "Running" }],
      steps: [
        {
          name: "init",
          terminated: { reason: "Completed", startedAt: TASK_STARTED_AT, finishedAt: INIT_FINISHED_AT },
        },
        {
          name: "test",
          terminated: { reason: "Completed", startedAt: INIT_FINISHED_AT, finishedAt: TEST_FINISHED_AT },
        },
        { name: "compile", running: { startedAt: TASK_STARTED_AT } },
        { name: "push", running: { startedAt: TASK_STARTED_AT } },
      ],
    },
  }) as unknown as TaskRun;

const renderMenu = () => {
  const taskRun = createTaskRun();
  const data = { taskRun, run: taskRun } as unknown as PipelineRunTaskData;

  render(
    <MenuAccordionView
      taskRunName="build"
      pipelineRunTasksByNameMap={new Map([["build", data]])}
      queryParamTaskRun="build"
      queryParamStep={undefined}
      onNavigate={vi.fn()}
    />
  );
};

const row = (name: RegExp) => screen.getByRole("button", { name });

describe("MenuAccordionView durations of a running task", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2025-01-01T00:05:50Z") });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("counts the running step from the end of the previous step", () => {
    renderMenu();

    expect(row(/build/)).toHaveTextContent("5m 50s");
    expect(row(/init/)).toHaveTextContent("31s");
    expect(row(/test/)).toHaveTextContent("5m 18s");
    expect(row(/compile/)).toHaveTextContent(/compile1s$/);
    expect(row(/push/)).toHaveTextContent(/push$/);
  });

  it("updates the task and the running step without new data", () => {
    renderMenu();

    act(() => vi.advanceTimersByTime(10_000));

    expect(row(/build/)).toHaveTextContent("6m");
    expect(row(/compile/)).toHaveTextContent(/compile11s$/);
    expect(row(/test/)).toHaveTextContent("5m 18s");
  });
});
