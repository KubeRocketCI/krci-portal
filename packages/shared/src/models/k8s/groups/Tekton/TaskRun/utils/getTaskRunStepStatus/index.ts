import { taskRunStepStatusFieldName } from "../../constants.js";
import { TaskRunStepReason, TaskRunStepState, TaskRunStepStatus } from "../../types.js";

export const getTaskRunStepStatus = (
  step: TaskRunStepState | undefined
): {
  statusObject: TaskRunStepState["terminated"] | TaskRunStepState["waiting"];
  status: TaskRunStepStatus | "Unknown";
  reason: TaskRunStepReason | "Unknown";
  finishedAt: string;
} => {
  const statusObject = step?.[taskRunStepStatusFieldName.running]
    ? undefined
    : step?.[taskRunStepStatusFieldName.waiting] || step?.[taskRunStepStatusFieldName.terminated];

  const status = step?.[taskRunStepStatusFieldName.running]
    ? taskRunStepStatusFieldName.running
    : step?.[taskRunStepStatusFieldName.waiting]
      ? taskRunStepStatusFieldName.waiting
      : step?.[taskRunStepStatusFieldName.terminated]
        ? taskRunStepStatusFieldName.terminated
        : "Unknown";

  return {
    statusObject,
    status,
    reason: statusObject?.reason || "Unknown",
    finishedAt: step?.terminated?.finishedAt || "",
  };
};
