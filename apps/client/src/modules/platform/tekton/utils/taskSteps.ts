import { TaskRunStepState, taskRunStepStatusReason } from "@my-project/shared";
import type { PipelineRunTaskData, TaskSpec } from "../pages/pipelinerun-details/hooks/types";

export function getTaskSteps(
  { taskRun, isWaiting }: Partial<Pick<PipelineRunTaskData, "taskRun" | "isWaiting">>,
  taskSpec: TaskSpec | undefined
): TaskRunStepState[] {
  const canStart = isWaiting || (!!taskRun && !taskRun.status?.completionTime);
  const steps = taskRun?.status?.steps;
  if (!steps) return (taskSpec?.steps ?? []).map(({ name }) => ({ name, waiting: canStart ? {} : undefined }));

  const currentIndex = steps.findIndex((step) => step.terminated?.reason !== taskRunStepStatusReason.Completed);
  if (currentIndex === -1) return steps;

  const canContinue = canStart && !steps[currentIndex].terminated;
  return steps.map((step, index) => {
    if (index < currentIndex) return step;
    if (index === currentIndex) return canStart ? step : { ...step, waiting: undefined };
    return {
      ...step,
      running: undefined,
      terminated: undefined,
      waiting: canContinue ? (step.waiting ?? {}) : undefined,
    };
  });
}
