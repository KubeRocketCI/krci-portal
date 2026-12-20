import {
  compareNames,
  isHistoryPipelineRun,
  pipelineRunTimeMs,
  taskRunLabels,
  type PipelineRun,
} from "@my-project/shared";
import { findHttpError, HttpCancelledError } from "../../clients/http/index.js";
import { withAccess } from "../../routers/pipelineRun/apiErrors.js";
import { findCodebaseBranch, getCodebase } from "../../routers/pipelineRun/lookup.js";
import type { PipelineRunObject } from "../../schemas/pipelineRunObject.js";
import type { PipelineRunList, PipelineRunListInput, RunHistoryState } from "../../schemas/pipelineRunList.js";
import { causeReasonOf } from "../../utils/restErrorReason/index.js";
import { decodeCursor, encodeCursor, type ListPosition } from "./cursor.js";
import {
  asksRunHistory,
  liveSelectorOf,
  matchesLiveRun,
  matchesObject,
  runHistoryFilterOf,
  runQueryOf,
  type RunQuery,
} from "./listQuery.js";
import { gitFactsOf, isBuildRun, needsFetchedCommit, type GitFacts } from "./gitFacts.js";
import { isOwnedByRun, listLiveCloneTaskRuns, listLiveRuns, type LiveStoreClient } from "./liveStore.js";
import { mergeRuns } from "./merge.js";
import { toPipelineRunObject, type Origin } from "./object.js";
import { historyTimeUs } from "./runTime.js";
import { MIN_RUN_HISTORY_PAGE_SIZE, type RunHistory, type RunHistoryPlace } from "./runHistory.js";

/** A list call reads at most this number of run history pages; more gives a short page with a cursor. */
export const MAX_RUN_HISTORY_PAGES = 10;

/** No further run history page after this time: a short page with a cursor. Also the time limit of each page read. */
const RUN_HISTORY_READ_BUDGET_MS = 10_000;

export type PipelineRunListRequest = PipelineRunListInput & { namespace: string };

/** `undefined`: no run history address. */
export type OpenHistory = (namespace: string, timeoutMs?: number) => RunHistory | undefined;

export interface ListStores {
  k8sClient: LiveStoreClient;
  portalUrl: string;
  openHistory: OpenHistory;
  logFault: (error: unknown, message: string) => void;
}

interface ListScope {
  namespace: string;
  query: RunQuery;
  position: ListPosition | undefined;
  limit: number;
}

interface RunHistoryRead {
  /** A prefix of the rows after the position, in the order of Tekton Results, that the list keeps. */
  runs: PipelineRun[];
  /** The last row read while the run history has more; `undefined` when it has no more rows. */
  lastRead: RunHistoryPlace | undefined;
  state: RunHistoryState;
}

export interface RunPage {
  runs: PipelineRun[];
  nextCursor: string | null;
  archive: RunHistoryState;
  history: RunHistory | undefined;
  objectOf: (run: PipelineRun) => PipelineRunObject;
}

/**
 * Live and run history runs, newest first, one item for each name: the live run wins.
 * The live list uses the Caller token: a 403 gives `permission_denied`, with no run history runs.
 * A run history that is not configured or that fails gives the live runs and its state.
 */
export async function listRuns(stores: ListStores, request: PipelineRunListRequest): Promise<PipelineRunList> {
  const { runs, nextCursor, archive, history, objectOf } = await readRunPage(stores, request);
  const facts = await readGitFacts(stores, request.namespace, history, runs);
  const items = runs.map((run) => {
    const own = facts.get(run);
    return own ? toPipelineRunObject(run, originOf(run), stores.portalUrl, own) : objectOf(run);
  });
  return { items, nextCursor, archive };
}

function originOf(run: PipelineRun): Origin {
  return isHistoryPipelineRun(run) ? "archived" : "live";
}

/** An archived item is a Result summary: it holds neither the tag nor the cloned commit. */
async function readGitFacts(
  stores: ListStores,
  namespace: string,
  history: RunHistory | undefined,
  runs: PipelineRun[]
): Promise<Map<PipelineRun, GitFacts>> {
  const builds = runs.filter(isBuildRun);
  const facts = new Map<PipelineRun, GitFacts>();
  await Promise.all([
    readLiveCommits(
      stores,
      namespace,
      builds.filter((run) => !isHistoryPipelineRun(run) && needsFetchedCommit(run)),
      facts
    ),
    readArchivedFacts(stores, namespace, history, builds.filter(isHistoryPipelineRun), facts),
  ]);
  return facts;
}

async function readLiveCommits(
  stores: ListStores,
  namespace: string,
  runs: PipelineRun[],
  facts: Map<PipelineRun, GitFacts>
): Promise<void> {
  if (runs.length === 0) return;
  try {
    const taskRuns = await withAccess("TaskRuns", "list", namespace, () =>
      listLiveCloneTaskRuns(
        stores.k8sClient,
        namespace,
        runs.map((run) => run.metadata.name)
      )
    );
    for (const run of runs) {
      facts.set(
        run,
        gitFactsOf(
          run,
          taskRuns.filter(
            (taskRun) =>
              taskRun.metadata.labels?.[taskRunLabels.parentPipelineRun] === run.metadata.name &&
              isOwnedByRun(taskRun, run)
          )
        )
      );
    }
  } catch (error) {
    if (causeReasonOf(error) !== "permission_denied") {
      stores.logFault(error, `TaskRun list of namespace '${namespace}' failed; no commit from fetch-repository`);
    }
  }
}

async function readArchivedFacts(
  stores: ListStores,
  namespace: string,
  history: RunHistory | undefined,
  runs: PipelineRun[],
  facts: Map<PipelineRun, GitFacts>
): Promise<void> {
  if (!history || runs.length === 0) return;
  const { sources, faults } = await history.readGitSources(
    runs.map((run) => run.metadata.name),
    new Set(runs.filter(needsFetchedCommit).map((run) => run.metadata.name))
  );
  for (const run of runs) {
    const source = sources.get(run.metadata.name);
    if (source) facts.set(run, gitFactsOf(source.run, source.taskRuns));
  }
  for (const fault of faults) {
    handleRunHistoryFault(stores, fault, `run history records of namespace '${namespace}' failed; no Git facts`);
  }
}

/** `resolved.branch`: a Branch that the Caller has read; its lookups and access checks are skipped. */
export async function readRunPage(
  stores: ListStores,
  { limit, cursor, ...filters }: PipelineRunListRequest,
  resolved: { branch?: string; environment?: string } = {}
): Promise<RunPage> {
  const { namespace, project, branch } = filters;
  const { branch: branchResource, environment: environmentResource } = resolved;
  const cursorScope = {
    ...filters,
    ...(branchResource !== undefined && { branchResource }),
    ...(environmentResource !== undefined && { environmentResource }),
  };
  const scope: ListScope = {
    namespace,
    query: {
      ...runQueryOf(filters),
      ...(environmentResource !== undefined && { environment: environmentResource }),
    },
    position: cursor === undefined ? undefined : decodeCursor(cursor, cursorScope),
    limit,
  };

  const live = await withAccess("PipelineRuns", "list", namespace, () =>
    listLiveRuns(stores.k8sClient, namespace, liveSelectorOf(scope.query))
  );
  if (branchResource !== undefined) {
    scope.query.branch = branchResource;
  } else if (project !== undefined) {
    await getCodebase(stores.k8sClient, namespace, project);
    if (branch !== undefined) {
      const codebaseBranch = await findCodebaseBranch(stores.k8sClient, namespace, project, branch);
      scope.query.branch = codebaseBranch.metadata.name;
    }
  }

  const objects = new Map<PipelineRun, PipelineRunObject>();
  const objectOf = (run: PipelineRun) => {
    const object = objects.get(run) ?? toPipelineRunObject(run, originOf(run), stores.portalUrl);
    objects.set(run, object);
    return object;
  };
  const liveRuns = live.filter(
    (run) => isLiveRunAfter(scope.position, run) && matchesLiveRun(scope.query, run, () => objectOf(run))
  );
  const liveNames = new Set(live.map((run) => run.metadata.name));
  const runHistory = stores.openHistory(namespace, RUN_HISTORY_READ_BUDGET_MS);
  const history = await readRunHistory(
    stores,
    runHistory,
    scope,
    (run) =>
      !liveNames.has(run.metadata.name) &&
      isHistoryRunAfter(scope.position, run) &&
      matchesObject(scope.query, () => objectOf(run)),
    liveRuns
  );

  const page = pageOf(liveRuns, history, scope);
  const runs = runHistory ? await withoutOlderCopies(stores, runHistory, page.runs, namespace) : page.runs;
  return {
    runs,
    nextCursor: page.next ? encodeCursor(page.next, cursorScope) : null,
    archive: history.state,
    history: runHistory,
    objectOf,
  };
}

async function readRunHistory(
  stores: ListStores,
  history: RunHistory | undefined,
  { namespace, query, position, limit }: ListScope,
  keep: (run: PipelineRun) => boolean,
  liveRuns: PipelineRun[]
): Promise<RunHistoryRead> {
  const none = { runs: [], lastRead: undefined };
  if (!history) return { ...none, state: "notConfigured" };
  if (!asksRunHistory(query)) return { ...none, state: "ready" };

  const filter = runHistoryFilterOf(query, position && boundOf(position));
  const pageSize = Math.max(MIN_RUN_HISTORY_PAGE_SIZE, limit + 1);
  const deadline = Date.now() + RUN_HISTORY_READ_BUDGET_MS;
  const runs: PipelineRun[] = [];
  let pageToken: string | undefined;
  let lastRead: RunHistoryPlace | undefined;
  try {
    for (let read = 0; read < MAX_RUN_HISTORY_PAGES; read++) {
      const page = await history.listRuns({ filter, pageSize, pageToken });
      // A page with no Result has no place: it ends the read.
      pageToken = page.last ? page.nextPageToken : undefined;
      lastRead = page.last ?? lastRead;
      runs.push(...page.runs.filter(keep));
      const ready = runs.length + liveRuns.filter((run) => isLiveRunReady(run, lastRead)).length;
      if (!pageToken || ready > limit || Date.now() > deadline) break;
    }
  } catch (error) {
    handleRunHistoryFault(stores, error, `run history list of namespace '${namespace}' failed; live runs only`);
    return { ...none, state: "unreachable" };
  }
  return { runs, lastRead: pageToken ? lastRead : undefined, state: "ready" };
}

/**
 * Keeps the first run history run of each name on the page, the newest in the order of Tekton Results, when the
 * run history has no newer copy, also of another filter: the read route gives the newest copy.
 * A fault of the lookup keeps the first run of each name.
 */
async function withoutOlderCopies(
  stores: ListStores,
  history: RunHistory,
  runs: PipelineRun[],
  namespace: string
): Promise<PipelineRun[]> {
  const firsts = new Map<string, PipelineRun>();
  for (const run of runs) {
    if (isHistoryPipelineRun(run) && !firsts.has(run.metadata.name)) firsts.set(run.metadata.name, run);
  }
  const unique = runs.filter((run) => !isHistoryPipelineRun(run) || firsts.get(run.metadata.name) === run);
  if (firsts.size === 0) return unique;
  try {
    const newer = await history.namesWithNewerCopy(
      [...firsts.values()].map((run) => ({
        name: run.metadata.name,
        timeUs: historyTimeUs(run),
        uid: run.metadata.uid ?? "",
      }))
    );
    return unique.filter((run) => !isHistoryPipelineRun(run) || !newer.has(run.metadata.name));
  } catch (error) {
    handleRunHistoryFault(stores, error, `newer copy lookup in namespace '${namespace}' failed; page kept`);
    return unique;
  }
}

/** Rethrows a cancel. `RunHistory` logs its `archive_unreachable` faults itself. */
function handleRunHistoryFault(stores: ListStores, error: unknown, message: string): void {
  if (findHttpError(error) instanceof HttpCancelledError) throw error;
  if (causeReasonOf(error) !== "archive_unreachable") stores.logFault(error, message);
}

/** The last run history row given or passed over; the end of the key when that row is newer than the key. */
function boundOf({ key, lastHistory }: ListPosition): { untilUs: number } | { after: RunHistoryPlace } {
  const endOfKey = key * 1000 + 999;
  return lastHistory && lastHistory.timeUs <= endOfKey ? { after: lastHistory } : { untilUs: endOfKey };
}

/** On an equal key the merge gives live runs first, in name order. */
function isLiveRunAfter(position: ListPosition | undefined, run: PipelineRun): boolean {
  if (!position) return true;
  const key = pipelineRunTimeMs(run);
  if (key !== position.key) return key < position.key;
  return position.lastLive !== null && compareNames(run.metadata.name, position.lastLive) > 0;
}

/** After the last run history row in the order of Tekton Results, and not after the position key. */
function isHistoryRunAfter(position: ListPosition | undefined, run: PipelineRun): boolean {
  if (!position) return true;
  if (pipelineRunTimeMs(run) > position.key) return false;
  const last = position.lastHistory;
  if (!last) return true;
  const [timeUs, uid] = [historyTimeUs(run), run.metadata.uid ?? ""];
  return timeUs < last.timeUs || (timeUs === last.timeUs && uid < last.uid);
}

/**
 * An unread run history row comes after the last row read, so a live run is ready at the key of that row or newer:
 * live runs come first on an equal key. The rows read are a prefix of the run history order: each is ready.
 */
function isLiveRunReady(run: PipelineRun, lastRead: RunHistoryPlace | undefined): boolean {
  return !lastRead || pipelineRunTimeMs(run) >= Math.floor(lastRead.timeUs / 1000);
}

/** Up to `limit` ready runs of `mergeRuns`. A page can be short and still have a next position. */
function pageOf(
  live: PipelineRun[],
  history: RunHistoryRead,
  { limit, position }: ListScope
): { runs: PipelineRun[]; next: ListPosition | undefined } {
  const merged = mergeRuns(live, history.runs);
  const ready = merged.filter((run) => isHistoryPipelineRun(run) || isLiveRunReady(run, history.lastRead));
  const runs = ready.slice(0, limit);
  const more = ready.length > limit || ready.length < merged.length || history.lastRead !== undefined;
  return { runs, next: more ? positionAfter(runs, position, history.lastRead) : undefined };
}

/** With no run on the page, each row read was dropped: the next read starts after the last row read. */
function positionAfter(
  runs: PipelineRun[],
  position: ListPosition | undefined,
  lastRead: RunHistoryPlace | undefined
): ListPosition {
  const last = runs.at(-1);
  if (!last) {
    const key = lastRead ? Math.floor(lastRead.timeUs / 1000) : (position?.key ?? 0);
    return {
      key,
      lastLive: position && position.key === key ? position.lastLive : "",
      lastHistory: lastRead ?? position?.lastHistory ?? null,
    };
  }
  const lastHistoryRun = runs.filter(isHistoryPipelineRun).at(-1);
  return {
    key: pipelineRunTimeMs(last),
    lastLive: isHistoryPipelineRun(last) ? null : last.metadata.name,
    lastHistory: lastHistoryRun
      ? { timeUs: historyTimeUs(lastHistoryRun), uid: lastHistoryRun.metadata.uid ?? "" }
      : (position?.lastHistory ?? null),
  };
}
