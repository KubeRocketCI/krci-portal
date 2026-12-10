import type { PipelineRun } from "../k8s/groups/Tekton/PipelineRun/types.js";

/**
 * Sort key of the merge: `creationTimestamp`, else `status.startTime`; 0 when it does not parse.
 * A history run in the live shape holds the Result `create_time` in `creationTimestamp`.
 */
export function pipelineRunTimeMs(pr: PipelineRun): number {
  const time = pr.metadata.creationTimestamp || pr.status?.startTime || "";
  return new Date(time).getTime() || 0;
}

/**
 * `history` must be in the live shape (`normalizeResultToPipelineRun`).
 * Both lists must be from one namespace: a live run replaces a history run with the same name.
 * Duplicate names within `history` are kept.
 * Sort: newest first by `pipelineRunTimeMs`. A run whose time does not parse goes last.
 * Equal times keep input order, live before history.
 */
export function mergeLiveAndHistoryPipelineRuns(live: PipelineRun[], history: PipelineRun[]): PipelineRun[] {
  const liveNames = new Set(live.map((pr) => pr.metadata.name));
  const merged = [...live, ...history.filter((pr) => !liveNames.has(pr.metadata.name))];

  return merged
    .map((pr) => ({ pr, timeMs: pipelineRunTimeMs(pr) }))
    .sort((a, b) => b.timeMs - a.timeMs)
    .map(({ pr }) => pr);
}
