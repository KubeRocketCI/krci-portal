import {
  getPipelineRunStatus,
  getTaskRunStatus,
  getTaskRunStepStatus,
  isPipelineRunPendingReason,
  isTaskRunPendingReason,
  pipelineRunPhase,
  pipelineRunReason,
  taskRunPhase,
  taskRunStatusReason,
  taskRunStepStatusFieldName,
  type ClassifiableRun,
  type PipelineRun,
  type TaskRunStepState,
} from "@my-project/shared";
import type { PipelineRunStatus } from "../../schemas/pipelineRunObject.js";

const IN_PROGRESS: ReadonlySet<PipelineRunStatus> = new Set(["Pending", "Running", "Cancelling"]);

/** `terminationReason` values of the Tekton v1 StepState; older releases set only `terminated.reason`. */
const STEP_CANCELLED_REASONS: ReadonlySet<string> = new Set([
  "skipped",
  "cancelled",
  taskRunStatusReason.taskruncancelled,
]);
const STEP_TIMEOUT_REASONS: ReadonlySet<string> = new Set(["timeoutexceeded", taskRunStatusReason.taskruntimeout]);

export function isInProgress(status: PipelineRunStatus): boolean {
  return IN_PROGRESS.has(status);
}

export function isFailure(status: PipelineRunStatus): boolean {
  return status === "Failed" || status === "Timeout";
}

/** A live run with no reason has not started: `Pending`. */
export function pipelineRunStatusOf(run: PipelineRun): PipelineRunStatus {
  const { phase, reason } = getPipelineRunStatus(run);
  switch (phase) {
    case pipelineRunPhase.succeeded:
      return "Succeeded";
    case pipelineRunPhase.failed:
      return reason === pipelineRunReason.pipelineruntimeout ? "Timeout" : "Failed";
    case pipelineRunPhase.cancelled:
      return "Cancelled";
    case pipelineRunPhase.cancelling:
      return "Cancelling";
    case pipelineRunPhase["in-progress"]:
      return reason === undefined || isPipelineRunPendingReason(reason) ? "Pending" : "Running";
    default:
      return "Unknown";
  }
}

/** A live TaskRun with no reason has not started: `Pending`. */
export function taskRunStatusOf(run: ClassifiableRun): PipelineRunStatus {
  const { phase, reason } = getTaskRunStatus(run);
  switch (phase) {
    case taskRunPhase.succeeded:
      return "Succeeded";
    case taskRunPhase.failed:
      return reason === taskRunStatusReason.taskruntimeout ? "Timeout" : "Failed";
    case taskRunPhase.cancelled:
      return "Cancelled";
    case taskRunPhase["in-progress"]:
      return reason === undefined || isTaskRunPendingReason(reason) ? "Pending" : "Running";
    default:
      return "Unknown";
  }
}

/** Tekton marks a Step that did not run after an earlier failure `Skipped`, with exit code 1: `Cancelled`. */
export function stepStatusOf(step: TaskRunStepState): PipelineRunStatus {
  const { status } = getTaskRunStepStatus(step);
  if (status === taskRunStepStatusFieldName.running) return "Running";
  if (status === taskRunStepStatusFieldName.waiting) return "Pending";
  if (status !== taskRunStepStatusFieldName.terminated || !step.terminated) return "Unknown";

  const reasons = [(step as { terminationReason?: string }).terminationReason, step.terminated.reason].map(
    (reason) => reason?.toLowerCase() ?? ""
  );
  if (reasons.some((reason) => STEP_CANCELLED_REASONS.has(reason))) return "Cancelled";
  if (reasons.some((reason) => STEP_TIMEOUT_REASONS.has(reason))) return "Timeout";
  return step.terminated.exitCode === 0 ? "Succeeded" : "Failed";
}
