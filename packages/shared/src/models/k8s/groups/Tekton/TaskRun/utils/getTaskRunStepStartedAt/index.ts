import { TaskRunStepState } from "../../types.js";

/**
 * Tekton starts all step containers together, and each one waits for the previous step. `startedAt` is the container
 * start until the step ends by itself; it stays the container start after a cancel, a timeout or an OOM kill.
 */
export const getTaskRunStepStartedAt = (
  steps: TaskRunStepState[] | undefined,
  stepName: string | undefined
): string => {
  const index = steps?.findIndex((step) => step.name === stepName) ?? -1;
  const step = steps?.[index];
  const previousStep = steps?.[index - 1];

  const startedAt = step?.terminated?.startedAt ?? step?.running?.startedAt;
  if (!startedAt) return "";
  if (step?.running && previousStep && !previousStep.terminated) return "";

  const previousFinishedAt = previousStep?.terminated?.finishedAt;
  if (!previousFinishedAt || Date.parse(previousFinishedAt) <= Date.parse(startedAt)) return startedAt;

  // A short step can end before the container of the previous step exits.
  const finishedAt = step?.terminated?.finishedAt;
  return finishedAt && Date.parse(previousFinishedAt) > Date.parse(finishedAt) ? startedAt : previousFinishedAt;
};
