import { pipelineRunTimeMs, type PipelineRun } from "@my-project/shared";
import type { RunPage } from "./list.js";

export type NewerRunPage = Pick<RunPage, "runs" | "nextCursor">;

export const MAX_NEWER_RUN_READS = 5;

/** Each page read has its own limit; this one bounds all reads of one lookup. */
export const NEWER_RUN_BUDGET_MS = 10_000;

type ReadPage = (cursor: string | undefined) => Promise<NewerRunPage>;

/** `complete: false`: the read limit or the time limit ended the scan before it found a run or the end of the list. */
async function scanForRun(
  readPage: ReadPage,
  accepts: (run: PipelineRun) => boolean
): Promise<{ run?: PipelineRun; complete: boolean }> {
  const deadline = Date.now() + NEWER_RUN_BUDGET_MS;
  let cursor: string | undefined;
  for (let read = 0; read < MAX_NEWER_RUN_READS && Date.now() <= deadline; read++) {
    const page = await readPage(cursor);
    const run = page.runs.find(accepts);
    if (run) return { run, complete: true };
    // A page can be empty and still have a cursor: the list drops rows after it reads them.
    if (!page.nextCursor) return { complete: true };
    cursor = page.nextCursor;
  }
  return { complete: false };
}

/**
 * The list is newest first: the first run other than `source` decides.
 * The archived copy of `source` can sort above its creation time, so the scan skips it by name.
 */
export async function findNewerRun(
  readPage: ReadPage,
  source: PipelineRun,
  logFault: (error: unknown, message: string) => void
): Promise<PipelineRun | undefined> {
  const { run: other, complete } = await scanForRun(readPage, (run) => run.metadata.name !== source.metadata.name);
  if (other) return pipelineRunTimeMs(other) > pipelineRunTimeMs(source) ? other : undefined;
  if (!complete) {
    logFault(
      new Error("no other run before the read limit or the time limit"),
      `newer run lookup for PipelineRun ${source.metadata.name} gave up; no newer run assumed`
    );
  }
  return undefined;
}

/** The first run of the list, which is newest first. `subject` names the list in the log. */
export async function findNewestRun(
  readPage: ReadPage,
  logFault: (error: unknown, message: string) => void,
  subject: string
): Promise<PipelineRun | undefined> {
  const { run, complete } = await scanForRun(readPage, () => true);
  if (!run && !complete) {
    logFault(
      new Error("no run before the read limit or the time limit"),
      `newest run lookup for ${subject} gave up; no run assumed`
    );
  }
  return run;
}
