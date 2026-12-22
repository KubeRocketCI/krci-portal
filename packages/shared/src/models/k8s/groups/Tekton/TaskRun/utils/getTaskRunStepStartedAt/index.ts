import { taskRunStepStatusReason } from "../../constants.js";
import { TaskRunStepState } from "../../types.js";

const OOM_KILLED: string = "OOMKilled";

/**
 * Tekton writes `terminated` with no `containerID` for a step that a cancel, a timeout or an image pull error stops.
 * With no `imageID`, the container never started, and `startedAt` is the creation time of the TaskRun.
 */
const hasNoContainerStart = ({ waiting, terminated, imageID }: TaskRunStepState) =>
  !!waiting || (!!terminated && !terminated.containerID && !imageID);

/** With the default Tekton flags, the first step waits until all containers of the pod run. */
const getFirstStepStartedAt = (steps: TaskRunStepState[], startedAt: string): string => {
  const { terminated: ended } = steps[0];
  if (ended?.containerID && ended.reason !== OOM_KILLED) return startedAt;
  if (steps.some(hasNoContainerStart)) return "";

  return steps.reduce((latest, { running, terminated }) => {
    const containerStartedAt = running?.startedAt ?? (terminated?.containerID ? undefined : terminated?.startedAt);
    return containerStartedAt && Date.parse(containerStartedAt) > Date.parse(latest) ? containerStartedAt : latest;
  }, startedAt);
};

/**
 * Tekton starts all step containers together, and each one waits for the previous step. `startedAt` is the container
 * start until the step ends by itself; it stays the container start after a cancel, a timeout or an OOM kill.
 * Needs the unchanged steps of the TaskRun status.
 */
export const getTaskRunStepStartedAt = (
  steps: TaskRunStepState[] | undefined,
  stepName: string | undefined
): string => {
  const index = steps?.findIndex((step) => step.name === stepName) ?? -1;
  const step = steps?.[index];

  const startedAt = step?.terminated?.startedAt ?? step?.running?.startedAt;
  if (!steps || !step || !startedAt || hasNoContainerStart(step)) return "";
  if (index === 0) return getFirstStepStartedAt(steps, startedAt);

  const previousSteps = steps.slice(0, index);
  if (previousSteps.some(({ terminated }) => terminated?.reason !== taskRunStepStatusReason.Completed)) return "";

  const previousFinishedAt = steps[index - 1].terminated?.finishedAt;
  if (!previousFinishedAt || Date.parse(previousFinishedAt) <= Date.parse(startedAt)) return startedAt;

  // A short step can end before the container of the previous step exits.
  const finishedAt = step.terminated?.finishedAt;
  return finishedAt && Date.parse(previousFinishedAt) > Date.parse(finishedAt) ? startedAt : previousFinishedAt;
};
