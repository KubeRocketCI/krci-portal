import type { TaskRun, TaskRunStepState } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { getTaskSteps } from "./taskSteps";

const STARTED_AT = "2025-01-01T00:00:00Z";
const ENDED_AT = "2025-01-01T00:05:00Z";

const taskRun = (status: { steps?: TaskRunStepState[]; completionTime?: string }) => ({ status }) as unknown as TaskRun;

describe("getTaskSteps with steps in the TaskRun status", () => {
  it("shows the steps after the working step as waiting and keeps the input", () => {
    const steps: TaskRunStepState[] = [
      { name: "init", terminated: { reason: "Completed", exitCode: 0 } },
      { name: "compile", running: { startedAt: STARTED_AT } },
      { name: "push", running: { startedAt: STARTED_AT } },
    ];
    const input = structuredClone(steps);

    expect(getTaskSteps({ taskRun: taskRun({ steps }) }, undefined)).toEqual([
      steps[0],
      steps[1],
      { name: "push", waiting: {} },
    ]);
    expect(steps).toEqual(input);
  });

  it("shows no state for the steps after a failed step", () => {
    const failed = { name: "test", terminated: { reason: "Error", exitCode: 1 } } as unknown as TaskRunStepState;
    const steps = [failed, { name: "push", running: { startedAt: STARTED_AT } }];

    expect(getTaskSteps({ taskRun: taskRun({ steps }) }, undefined)).toEqual([failed, { name: "push" }]);
  });

  it("shows no waiting step when the TaskRun ended", () => {
    const steps = [
      { name: "compile", waiting: {} },
      { name: "push", waiting: {} },
    ];

    expect(getTaskSteps({ taskRun: taskRun({ steps, completionTime: ENDED_AT }) }, undefined)).toEqual([
      { name: "compile" },
      { name: "push" },
    ]);
  });
});

describe("getTaskSteps with no step in the TaskRun status", () => {
  const taskSpec = { steps: [{ name: "compile" }] };

  it.each([
    ["the task waits", { isWaiting: true }],
    ["the pod of the TaskRun has not started", { taskRun: taskRun({}) }],
  ])("shows the steps of the Task as waiting when %s", (_, data) => {
    expect(getTaskSteps(data, taskSpec)).toEqual([{ name: "compile", waiting: {} }]);
  });

  it.each([
    ["the task never ran", { isWaiting: false }],
    ["the TaskRun ended", { taskRun: taskRun({ completionTime: ENDED_AT }) }],
  ])("shows no state when %s", (_, data) => {
    expect(getTaskSteps(data, taskSpec)).toEqual([{ name: "compile" }]);
  });
});
