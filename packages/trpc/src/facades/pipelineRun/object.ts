import {
  getPipelineRunAnnotation,
  getPipelineRunStatus,
  getStageNameOfResource,
  getTaskRunStatus,
  getTaskRunStepStatus,
  PIPELINE_RUN_NO_MESSAGE,
  pipelineRunLabels,
  stripTrailingSlash,
  taskRunLabels,
  tektonResultAnnotations,
  type PipelineRun,
  type TaskRun,
} from "@my-project/shared";
import type {
  PipelineRunObject,
  PipelineRunStepObject,
  PipelineRunTaskObject,
} from "../../schemas/pipelineRunObject.js";
import { httpUrlOf } from "../../utils/httpUrl/index.js";
import { pipelineRunStatusOf, stepStatusOf, taskRunStatusOf } from "./status.js";

const FULL_COMMIT_SHA = /^[0-9a-f]{40}$/;

export type Origin = PipelineRunObject["origin"];

/** A value that is not a full commit SHA, such as a branch name, is null. */
function commitShaOf(run: PipelineRun): string | null {
  const value = getPipelineRunAnnotation(run, tektonResultAnnotations.gitCommitSha)?.toLowerCase();
  return value !== undefined && FULL_COMMIT_SHA.test(value) ? value : null;
}

/** `DEFAULT_CLUSTER_NAME` is the cluster segment of each Portal route; no cluster name gives null. */
function portalUrlOf(portalUrl: string, namespace: string, name: string): string | null {
  const cluster = process.env.DEFAULT_CLUSTER_NAME;
  if (!cluster || !portalUrl) return null;
  const path = ["c", cluster, "cicd", "pipelineruns", namespace, name].map(encodeURIComponent).join("/");
  return `${stripTrailingSlash(portalUrl)}/${path}`;
}

/**
 * With no change number, the Git branch is the Branch that the run builds: the Portal writes it there.
 * Only the Gerrit triggers write a patchset number; their Git branch is `FETCH_HEAD` or the target branch.
 */
export function sourceBranchOf(run: PipelineRun): string | null {
  const isChange = getPipelineRunAnnotation(run, tektonResultAnnotations.gitChangeNumber) !== undefined;
  const isGerritChange = getPipelineRunAnnotation(run, tektonResultAnnotations.gitPatchsetNumber) !== undefined;
  return isChange && !isGerritChange
    ? (getPipelineRunAnnotation(run, tektonResultAnnotations.gitBranch) ?? null)
    : null;
}

/**
 * Git facts come from the annotation `results.tekton.dev/resultAnnotations`, on the two stores.
 * `branch`: the target branch of the run (the Branch that a Build run builds), else the Git branch.
 */
export function toPipelineRunObject(run: PipelineRun, origin: Origin, portalUrl: string): PipelineRunObject {
  const annotation = (key: string) => getPipelineRunAnnotation(run, key) ?? null;
  const labels = run.metadata.labels ?? {};
  const { message } = getPipelineRunStatus(run);
  const namespace = run.metadata.namespace ?? "";
  const deployment = labels[pipelineRunLabels.cdPipeline] || null;

  return {
    name: run.metadata.name,
    namespace,
    project: labels[pipelineRunLabels.codebase] || null,
    branch: annotation(tektonResultAnnotations.gitTargetBranch) ?? annotation(tektonResultAnnotations.gitBranch),
    sourceBranch: sourceBranchOf(run),
    changeNumber: annotation(tektonResultAnnotations.gitChangeNumber),
    changeUrl: httpUrlOf(annotation(tektonResultAnnotations.gitChangeUrl) ?? undefined),
    author: annotation(tektonResultAnnotations.gitAuthor),
    type: labels[pipelineRunLabels.pipelineType] || null,
    pipeline: run.spec?.pipelineRef?.name || labels[pipelineRunLabels.pipeline] || null,
    deployment,
    environment:
      deployment === null
        ? null
        : (getStageNameOfResource(deployment, labels[pipelineRunLabels.cdStage] ?? "") ?? null),
    status: pipelineRunStatusOf(run),
    message: message === PIPELINE_RUN_NO_MESSAGE ? null : message,
    startTime: run.status?.startTime ?? null,
    completionTime: run.status?.completionTime ?? null,
    commitSha: commitShaOf(run),
    origin,
    portalUrl: portalUrlOf(portalUrl, namespace, run.metadata.name),
  };
}

export function toResults(run: PipelineRun): { name: string; value: string }[] {
  return (run.status?.results ?? []).map(({ name, value }) => ({
    name,
    value: typeof value === "string" ? value : JSON.stringify(value ?? null),
  }));
}

export interface TaskEntry {
  task: PipelineRunTaskObject;
  taskRun: TaskRun;
}

export function toTasks(run: PipelineRun, taskRuns: TaskRun[]): TaskEntry[] {
  const order = new Map((run.status?.childReferences ?? []).map((child, index) => [child.name, index]));
  const rank = (taskRun: TaskRun) => order.get(taskRun.metadata.name) ?? Number.MAX_SAFE_INTEGER;
  const startOf = (taskRun: TaskRun) => Date.parse(taskRun.status?.startTime ?? "") || Number.MAX_SAFE_INTEGER;

  return [...taskRuns]
    .sort((a, b) => rank(a) - rank(b) || startOf(a) - startOf(b))
    .map((taskRun) => ({ task: toTask(taskRun), taskRun }));
}

function toTask(taskRun: TaskRun): PipelineRunTaskObject {
  const retriesStatus: unknown = taskRun.status?.retriesStatus;
  return {
    name: taskRun.metadata.labels?.[taskRunLabels.pipelineTask] || taskRun.metadata.name,
    status: taskRunStatusOf(taskRun),
    message: getTaskRunStatus(taskRun).message || null,
    startTime: taskRun.status?.startTime ?? null,
    completionTime: taskRun.status?.completionTime ?? null,
    retries: Array.isArray(retriesStatus) ? retriesStatus.length : 0,
    steps: (taskRun.status?.steps ?? []).map((step): PipelineRunStepObject => {
      const { startedAt, finishedAt } = getTaskRunStepStatus(step);
      return {
        name: step.name ?? "",
        status: stepStatusOf(step),
        exitCode: step.terminated?.exitCode ?? null,
        startTime: startedAt || null,
        completionTime: finishedAt || null,
      };
    }),
  };
}
