import { getApprovalTaskStatusDisplay } from "@/k8s/api/groups/KRCI/ApprovalTask";
import { getTaskRunStatusDisplay } from "@/k8s/api/groups/Tekton/TaskRun";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { K8sResourceStatusDisplay } from "@/k8s/types";
import { ApprovalTask, ClassifiableRun } from "@my-project/shared";
import { Clock } from "lucide-react";

/** One status per pipeline task. With an ApprovalTask: the approval rule. Without: the run. */
export const getPipelineTaskStatusDisplay = (task: {
  approvalTask?: ApprovalTask;
  run?: ClassifiableRun;
  isWaiting?: boolean;
}): K8sResourceStatusDisplay => {
  if (task.isWaiting) return { component: Clock, color: STATUS_COLOR.UNKNOWN, label: "Waiting" };

  return task.approvalTask
    ? getApprovalTaskStatusDisplay(task.approvalTask, task.run)
    : getTaskRunStatusDisplay(task.run);
};
