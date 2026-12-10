import { mergeLiveAndHistoryPipelineRuns, type PipelineRun } from "@my-project/shared";
import { historyTimeUs } from "./runTime.js";

export const compareNames = (a: string, b: string): number => a.localeCompare(b);

export const byRunName = (a: PipelineRun, b: PipelineRun) => compareNames(a.metadata.name, b.metadata.name);

/** The order of Tekton Results: `create_time` desc, then uid desc. A list cursor resumes in this order. */
export const byHistoryOrder = (a: PipelineRun, b: PipelineRun): number => {
  const [uidA, uidB] = [a.metadata.uid ?? "", b.metadata.uid ?? ""];
  return historyTimeUs(b) - historyTimeUs(a) || (uidA === uidB ? 0 : uidA < uidB ? 1 : -1);
};

/**
 * The merge of the Portal server: newest first by `pipelineRunTimeMs`; on an equal key live runs first by name,
 * then run history runs in `historyOrder`. A live run replaces each run history run with its name;
 * run history runs with one name stay. All runs are of one namespace.
 */
export function mergeRuns(
  live: PipelineRun[],
  history: PipelineRun[],
  historyOrder: (a: PipelineRun, b: PipelineRun) => number = byHistoryOrder
): PipelineRun[] {
  return mergeLiveAndHistoryPipelineRuns([...live].sort(byRunName), [...history].sort(historyOrder));
}
