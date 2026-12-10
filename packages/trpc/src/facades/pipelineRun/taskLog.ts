import { getPipelineRunTaskGraphDefinitions, type PipelineRun } from "@my-project/shared";
import { LogExcerpt, type LogExcerptOptions, type LogExcerptResult } from "./log.js";
import type { TaskEntry } from "./object.js";
import type { LogPresence, ReadLog } from "./runHistory.js";

export function taskNamesOf(run: PipelineRun, tasks: TaskEntry[]): Set<string> {
  return new Set([
    ...getPipelineRunTaskGraphDefinitions(run).allTasks.flatMap(({ name }) => name ?? []),
    ...childTaskNamesOf(run),
    ...tasks.map(({ task }) => task.name),
  ]);
}

/** Each child is a TaskRun or a run of a custom Task. */
export function childTaskNamesOf(run: PipelineRun): string[] {
  return (run.status?.childReferences ?? []).flatMap(({ pipelineTaskName }) => pipelineTaskName ?? []);
}

const PRESENCE_RANK: Record<LogPresence, number> = { stored: 3, empty: 2, notStored: 1, noRecord: 0 };

/** One Task log from all `taskRunNames`: a matrix Task has a TaskRun for each combination. */
export async function readTaskLog(
  readLog: ReadLog,
  taskRunNames: string[],
  options: LogExcerptOptions
): Promise<{ presences: LogPresence[]; presence: LogPresence; result: LogExcerptResult }> {
  const excerpt = new LogExcerpt(options);
  const presences: LogPresence[] = [];
  for (const name of taskRunNames) presences.push(await readLog(name, (text) => excerpt.push(text)));
  const presence = presences.reduce<LogPresence>(
    (strongest, found) => (PRESENCE_RANK[found] > PRESENCE_RANK[strongest] ? found : strongest),
    "noRecord"
  );
  return { presences, presence, result: excerpt.end() };
}
