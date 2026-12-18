import { pipelineRunTimeMs, type PipelineRun } from "@my-project/shared";
import type { RunPage } from "./list.js";

export type NewerRunPage = Pick<RunPage, "runs" | "nextCursor">;

export const MAX_NEWER_RUN_READS = 5;

/** Each page read has its own limit; this one bounds all reads of one lookup. */
export const NEWER_RUN_BUDGET_MS = 10_000;

/**
 * The list is newest first: the first run other than `source` decides.
 * The archived copy of `source` can sort above its creation time, so the scan skips it by name.
 */
export async function findNewerRun(
  readPage: (cursor: string | undefined) => Promise<NewerRunPage>,
  source: PipelineRun,
  logFault: (error: unknown, message: string) => void
): Promise<PipelineRun | undefined> {
  const sourceMs = pipelineRunTimeMs(source);
  const deadline = Date.now() + NEWER_RUN_BUDGET_MS;
  let cursor: string | undefined;
  for (let read = 0; read < MAX_NEWER_RUN_READS && Date.now() <= deadline; read++) {
    const page = await readPage(cursor);
    const other = page.runs.find((run) => run.metadata.name !== source.metadata.name);
    if (other) return pipelineRunTimeMs(other) > sourceMs ? other : undefined;
    // A page can be empty and still have a cursor: the list drops rows after it reads them.
    if (!page.nextCursor) return undefined;
    cursor = page.nextCursor;
  }
  logFault(
    new Error("no other run before the read limit or the time limit"),
    `newer run lookup for PipelineRun ${source.metadata.name} gave up; no newer run assumed`
  );
  return undefined;
}
