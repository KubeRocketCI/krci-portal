import {
  fetchRepositoryTask,
  pipelineRunLabels,
  pipelineType,
  tektonResultAnnotations,
  type PipelineRun,
  type PipelineRunRef,
  type TaskRun,
} from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import type { TRPCContext } from "../../context/types.js";
import {
  FAILURE_EXCERPT_LINES,
  FAILURE_EXCERPT_LINE_WIDTH,
  pipelineRunBasicSchema,
  type PipelineRunBasic,
  type PipelineRunRead,
  type PipelineRunView,
} from "../../schemas/pipelineRunObject.js";
import type { PipelineRunList } from "../../schemas/pipelineRunList.js";
import {
  NOT_ARCHIVED_RETRY_AFTER_SECONDS,
  type PipelineRunLogs,
  type PipelineRunLogsInput,
} from "../../schemas/pipelineRunLogs.js";
import { causeReasonOf, publicCause } from "../../utils/restErrorReason/index.js";
import { gitFactsOf, needsFetchedCommit } from "./gitFacts.js";
import { readLastBuildRuns, type LastBuildRuns } from "./lastBuildRuns.js";
import { listRuns, readRunPage, type ListStores, type OpenHistory, type PipelineRunListRequest } from "./list.js";
import { getLiveRun, isEnvironmentRunType, listLiveTaskRuns, type LiveStoreClient } from "./liveStore.js";
import { findNewerRun } from "./newerRun.js";
import { toPipelineRunObject, toResults, toTasks, type Origin, type TaskEntry } from "./object.js";
import { RunHistory, type ArchivedRun, type ReadLog } from "./runHistory.js";
import { isFailure, isInProgress, pipelineRunStatusOf } from "./status.js";
import { childTaskNamesOf, readTaskLog, taskNamesOf } from "./taskLog.js";

/**
 * Time limit of each run history request when the answer only adds data: the stored copy of an
 * ended live run, and the stop of a run that is not live.
 */
const OPTIONAL_READ_TIMEOUT_MS = 5_000;

/**
 * Time after the end of a PipelineRun or a TaskRun in which the run history can still lack its record or the
 * content of its log. After this time, a missing record or log is not stored.
 */
const ARCHIVE_DELAY_MS = 30_000;

export type FaultLog = (error: unknown, message: string) => void;

export function requestFaultLog(ctx: Pick<TRPCContext, "req">): FaultLog {
  return (error, message) => ctx.req?.log?.warn({ err: error }, message);
}

interface LoadedRun {
  run: PipelineRun;
  taskRuns: TaskRun[];
  origin: Origin;
  /** `undefined` for a live run: the run history does not have its logs yet. */
  readLog?: ReadLog;
  /** The Portal details page reads the run history only after a 404 of the cluster. */
  portalLink: boolean;
}

/**
 * `optional`: a fault of the run history for an ended live run gives the live copy, and a log read fault
 * gives no log. `required`: each fault of the run history is the error of the call.
 */
type HistoryUse = "optional" | "required";

export type PipelineRunLogsRequest = Omit<PipelineRunLogsInput, "name" | "namespace">;

/**
 * PipelineRun operations over the live store and the run history (ADR 0005).
 * Live store reads use the Caller client. Run history reads use the Portal ServiceAccount
 * for each authenticated Caller: the platform has no tenants.
 * One instance serves one request.
 */
export class PipelineRunFacade {
  /** Namespaces whose run history failed in this request; no second lookup there. */
  private readonly failedHistory = new Set<string>();

  private readonly historyOpener: OpenHistory = (namespace, timeoutMs) => this.openHistory(namespace, timeoutMs);

  /** `logFault` gets each fault that the facade answers with less data instead of an error. */
  constructor(
    private readonly k8sClient: LiveStoreClient,
    private readonly portalUrl: string,
    private readonly logFault: FaultLog
  ) {}

  async read(ref: PipelineRunRef, view?: "full"): Promise<PipelineRunRead>;
  async read(ref: PipelineRunRef, view: "basic"): Promise<PipelineRunBasic>;
  async read(ref: PipelineRunRef, view: PipelineRunView): Promise<PipelineRunRead | PipelineRunBasic>;
  async read(ref: PipelineRunRef, view: PipelineRunView = "full"): Promise<PipelineRunRead | PipelineRunBasic> {
    return this.readWith(ref, view, this.historyOpener);
  }

  private async readWith(ref: PipelineRunRef, view: "basic", openHistory: OpenHistory): Promise<PipelineRunBasic>;
  private async readWith(
    ref: PipelineRunRef,
    view: PipelineRunView,
    openHistory: OpenHistory
  ): Promise<PipelineRunRead | PipelineRunBasic>;
  private async readWith(
    ref: PipelineRunRef,
    view: PipelineRunView,
    openHistory: OpenHistory
  ): Promise<PipelineRunRead | PipelineRunBasic> {
    const loaded = await this.load(ref, "optional", view, openHistory);
    const tasks = toTasks(loaded.run, loaded.taskRuns);
    const object = toPipelineRunObject(
      loaded.run,
      loaded.origin,
      loaded.portalLink ? this.portalUrl : "",
      gitFactsOf(loaded.run, loaded.taskRuns)
    );

    const full: PipelineRunRead = {
      ...object,
      results: toResults(loaded.run),
      tasks: tasks.map(({ task }) => task),
      failureCause: isFailure(object.status) ? await failureCauseOf(object.status, tasks, loaded.readLog) : null,
    };
    return view === "basic" ? toBasic(full) : full;
  }

  async manifest(ref: PipelineRunRef): Promise<PipelineRun> {
    let live: PipelineRun | undefined;
    try {
      live = await getLiveRun(this.k8sClient, ref.namespace, ref.name);
    } catch (error) {
      if (!isPermissionDenied(error)) throw error;
      const archived = await this.openHistory(ref.namespace)?.findManifestByName(ref.name);
      if (!archived) throw error;
      return archived;
    }
    if (live) {
      const recordName = live.metadata.annotations?.[tektonResultAnnotations.tektonRecordRef];
      if (recordName && !isInProgress(pipelineRunStatusOf(live))) {
        try {
          const archived = await this.openHistory(ref.namespace, OPTIONAL_READ_TIMEOUT_MS)?.findManifestByRecordName(
            recordName,
            live.metadata.uid
          );
          if (archived) return archived;
        } catch (error) {
          this.logFault(
            error,
            `run history read of ended PipelineRun ${ref.namespace}/${ref.name} failed; live copy used`
          );
        }
      }
      return live;
    }
    const history = this.openHistory(ref.namespace);
    if (!history) throw archiveNotConfigured(ref);
    const archived = await history.findManifestByName(ref.name);
    if (!archived) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: `PipelineRun '${ref.name}' not found in namespace '${ref.namespace}'`,
        cause: publicCause("tekton-results", "pipelinerun_not_found", {
          pipelineRun: ref.name,
          namespace: ref.namespace,
        }),
      });
    }
    return archived;
  }

  async logs(ref: PipelineRunRef, request: PipelineRunLogsRequest): Promise<PipelineRunLogs> {
    if (!this.openHistory(ref.namespace)) throw archiveNotConfigured(ref);
    const loaded = await this.load(ref, "required");
    const tasks = toTasks(loaded.run, loaded.taskRuns);
    const taskNames = taskNamesOf(loaded.run, tasks);
    const inProgress = isInProgress(pipelineRunStatusOf(loaded.run));
    // Before Tekton resolves the Pipeline, the run has no Task names.
    if (inProgress && taskNames.size === 0) return { state: "notReady", reason: "runInProgress" };
    if (!taskNames.has(request.task)) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: `PipelineRun '${ref.namespace}/${ref.name}' has no Task '${request.task}'`,
        cause: publicCause("tekton-results", "task_not_found", { task: request.task, pipelineRun: ref.name }),
      });
    }
    if (inProgress) return { state: "notReady", reason: "runInProgress" };

    const entries = tasks.filter(({ task }) => task.name === request.task);
    if (entries.length === 0) {
      const ranAsCustomTask = childTaskNamesOf(loaded.run).includes(request.task);
      return { state: "unavailable", reason: ranAsCustomTask ? "logNotStored" : "taskNotRun" };
    }
    const notArchivedYet: PipelineRunLogs = {
      state: "notReady",
      reason: "notArchivedYet",
      retryAfterSeconds: NOT_ARCHIVED_RETRY_AFTER_SECONDS,
    };
    const logNotStored: PipelineRunLogs = { state: "unavailable", reason: "logNotStored" };
    if (!loaded.readLog) return endedRecently(loaded.run.status?.completionTime) ? notArchivedYet : logNotStored;

    const taskRunNames = entries.map(({ taskRun }) => taskRun.metadata.name);
    const { presences, presence, result } = await readTaskLog(loaded.readLog, taskRunNames, request);
    // A Log record with no content is also the state of an upload in progress.
    const pending = entries.some(
      ({ task }, i) => (presences[i] === "noRecord" || presences[i] === "empty") && endedRecently(task.completionTime)
    );
    if (pending) return notArchivedYet;
    switch (presence) {
      case "noRecord":
      case "notStored":
        return logNotStored;
      case "empty":
        return { state: "empty", totalLines: 0 };
      case "stored":
        break;
    }
    if (result.totalLines === 0) return { state: "empty", totalLines: 0 };
    if (request.contains !== undefined && result.matchedLines === 0) {
      return { state: "noMatch", searchedLines: result.totalLines };
    }
    return {
      state: "available",
      text: result.text,
      totalLines: result.totalLines,
      returnedLines: result.returnedLines,
      truncated: result.truncated,
      stepFiltered: result.stepFiltered,
      ...(request.contains !== undefined && { matchedLines: result.matchedLines }),
    };
  }

  list(request: PipelineRunListRequest): Promise<PipelineRunList> {
    return listRuns(this.listStores(), request);
  }

  /** A run history that fails gives the live runs only. */
  findNewerBuildRun(
    source: PipelineRun,
    { namespace, project, branchResource }: { namespace: string; project: string; branchResource: string }
  ): Promise<PipelineRun | undefined> {
    return this.findNewerRunOf(source, { namespace, project, type: pipelineType.build }, { branch: branchResource });
  }

  findNewerEnvironmentRun(
    source: PipelineRun,
    { namespace, cdPipeline, cdStage }: { namespace: string; cdPipeline: string; cdStage: string }
  ): Promise<PipelineRun | undefined> {
    return this.findNewerRunOf(source, { namespace, deployment: cdPipeline }, { environment: cdStage }, (run) =>
      isEnvironmentRunType(run.metadata.labels?.[pipelineRunLabels.pipelineType])
    );
  }

  /** `branchResources`: CodebaseBranch resource names, not Git branch names. */
  readLastBuildRuns(namespace: string, branchResources: readonly string[]): Promise<LastBuildRuns> {
    return readLastBuildRuns(
      this.listStores(),
      (name, openHistory) => this.readWith({ namespace, name }, "basic", openHistory),
      namespace,
      branchResources
    );
  }

  private findNewerRunOf(
    source: PipelineRun,
    filters: Omit<PipelineRunListRequest, "limit" | "cursor">,
    resolved: { branch?: string; environment?: string },
    keep: (run: PipelineRun) => boolean = () => true
  ): Promise<PipelineRun | undefined> {
    const stores = this.listStores();
    return findNewerRun(
      async (cursor) => {
        // A page of 2 holds `source` and one other run.
        const page = await readRunPage(stores, { ...filters, limit: 2, cursor }, resolved);
        return { ...page, runs: page.runs.filter(keep) };
      },
      source,
      this.logFault
    );
  }

  private listStores(): ListStores {
    return {
      k8sClient: this.k8sClient,
      portalUrl: this.portalUrl,
      openHistory: this.historyOpener,
      logFault: this.logFault,
    };
  }

  /** For a run that is not live. A fault of the run history gives false. */
  async isInRunHistory(ref: PipelineRunRef): Promise<boolean> {
    if (this.failedHistory.has(ref.namespace)) return false;
    try {
      const history = this.openHistory(ref.namespace, OPTIONAL_READ_TIMEOUT_MS);
      return history ? await history.has(ref.name) : false;
    } catch (error) {
      this.failedHistory.add(ref.namespace);
      this.logFault(error, `run history lookup of PipelineRun ${ref.namespace}/${ref.name} failed`);
      return false;
    }
  }

  private openHistory(namespace: string, timeoutMs?: number): RunHistory | undefined {
    return RunHistory.open(namespace, { timeoutMs, logFault: this.logFault });
  }

  /**
   * Selection by run state. In progress: live. Ended: the run history copy that the watcher named
   * on the live run, else the live copy. Not live: the run history.
   */
  private async load(
    ref: PipelineRunRef,
    historyUse: HistoryUse,
    view: PipelineRunView = "full",
    openHistory: OpenHistory = this.historyOpener
  ): Promise<LoadedRun> {
    let live: PipelineRun | undefined;
    try {
      live = await getLiveRun(this.k8sClient, ref.namespace, ref.name);
    } catch (error) {
      if (!isPermissionDenied(error)) throw error;
      return this.archivedForCallerWithoutLiveAccess(ref, error, openHistory);
    }
    if (live) {
      const archived = isInProgress(pipelineRunStatusOf(live))
        ? undefined
        : await this.archivedCopyOf(live, ref, historyUse, openHistory);
      return (
        archived ?? {
          run: live,
          taskRuns: await this.liveTaskRunsOf(live, view),
          origin: "live",
          portalLink: true,
        }
      );
    }

    const history = openHistory(ref.namespace);
    if (!history) throw archiveNotConfigured(ref);
    const archived = await history.findByName(ref.name);
    if (!archived) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: `PipelineRun '${ref.name}' not found in namespace '${ref.namespace}'`,
        cause: publicCause("tekton-results", "pipelinerun_not_found", {
          pipelineRun: ref.name,
          namespace: ref.namespace,
        }),
      });
    }
    return asLoaded(archived, true);
  }

  private liveTaskRunsOf(run: PipelineRun, view: PipelineRunView): Promise<TaskRun[]> {
    if (view === "full" || isFailure(pipelineRunStatusOf(run))) return listLiveTaskRuns(this.k8sClient, run);
    if (!needsFetchedCommit(run)) return Promise.resolve([]);
    return listLiveTaskRuns(this.k8sClient, run, fetchRepositoryTask.name);
  }

  /**
   * Each authenticated Caller reads the run history. A run that the run history does not have can be
   * live, so the 403 of the live store stays.
   */
  private async archivedForCallerWithoutLiveAccess(
    ref: PipelineRunRef,
    denied: TRPCError,
    openHistory: OpenHistory
  ): Promise<LoadedRun> {
    const archived = await openHistory(ref.namespace)?.findByName(ref.name);
    if (!archived) throw denied;
    return asLoaded(archived, false);
  }

  private async archivedCopyOf(
    live: PipelineRun,
    ref: PipelineRunRef,
    historyUse: HistoryUse,
    openHistory: OpenHistory
  ): Promise<LoadedRun | undefined> {
    const recordName = live.metadata.annotations?.[tektonResultAnnotations.tektonRecordRef];
    if (!recordName) return undefined;
    if (historyUse === "required") {
      const archived = await openHistory(ref.namespace)?.findByRecordName(recordName, live.metadata.uid);
      return archived && asLoaded(archived, true);
    }
    try {
      const history = openHistory(ref.namespace, OPTIONAL_READ_TIMEOUT_MS);
      const archived = await history?.findByRecordName(recordName, live.metadata.uid);
      if (!archived) return undefined;
      const readLog: ReadLog = (taskRunName, onChunk) =>
        archived.readLog(taskRunName, onChunk).catch((error: unknown) => {
          this.logFault(error, `log read of TaskRun ${ref.namespace}/${taskRunName} failed; excerpt is null`);
          return "notStored" as const;
        });
      return { ...asLoaded(archived, true), readLog };
    } catch (error) {
      this.logFault(error, `run history read of ended PipelineRun ${ref.namespace}/${ref.name} failed; live copy used`);
      return undefined;
    }
  }
}

function asLoaded(archived: ArchivedRun, portalLink: boolean): LoadedRun {
  return { ...archived, origin: "archived", portalLink };
}

/** No completion time: the run ends now. */
function endedRecently(completionTime: string | null | undefined): boolean {
  const end = Date.parse(completionTime ?? "");
  return Number.isNaN(end) || Date.now() - end < ARCHIVE_DELAY_MS;
}

function archiveNotConfigured(ref: PipelineRunRef): TRPCError {
  return new TRPCError({
    code: "NOT_FOUND",
    message: `PipelineRun '${ref.namespace}/${ref.name}': TEKTON_RESULTS_URL is not configured`,
    cause: publicCause("tekton-results", "archive_not_configured"),
  });
}

function isPermissionDenied(error: unknown): error is TRPCError {
  return error instanceof TRPCError && causeReasonOf(error) === "permission_denied";
}

/**
 * The failed Task: the Task with status `Failed` or `Timeout` that ended first. A `Timeout` run with no
 * such Task: the `Cancelled` Task that ended first, because Tekton cancels the running TaskRuns at the timeout.
 * The failed Step: the first Step in sequence with an exit code that is not zero.
 * The excerpt: the log of that Step, else of the Task, as the logs call gives it with 25 lines; null with no
 * `readLog`, a log that is not stored or has no line, or a log read fault that `readLog` answers with `notStored`.
 * No failed Task: null.
 */
async function failureCauseOf(
  status: PipelineRunRead["status"],
  tasks: TaskEntry[],
  readLog: LoadedRun["readLog"]
): Promise<PipelineRunRead["failureCause"]> {
  const failed =
    firstEnded(tasks.filter(({ task }) => isFailure(task.status))) ??
    (status === "Timeout" ? firstEnded(tasks.filter(({ task }) => task.status === "Cancelled")) : undefined);
  if (!failed) return null;

  const step = failed.task.steps.find((s) => s.exitCode !== null && s.exitCode !== 0)?.name ?? null;
  if (!readLog) return { task: failed.task.name, step, excerpt: null };
  const { presence, result } = await readTaskLog(readLog, [failed.taskRun.metadata.name], {
    step: step ?? undefined,
    lines: FAILURE_EXCERPT_LINES,
    lineWidth: FAILURE_EXCERPT_LINE_WIDTH,
  });
  const hasLines = presence === "stored" && result.totalLines > 0;
  return { task: failed.task.name, step, excerpt: hasLines ? result.text : null };
}

const BASIC_KEYS = Object.keys(pipelineRunBasicSchema.shape) as (keyof PipelineRunBasic)[];

function toBasic(run: PipelineRunRead): PipelineRunBasic {
  return Object.fromEntries(BASIC_KEYS.map((key) => [key, run[key]])) as PipelineRunBasic;
}

function firstEnded(tasks: TaskEntry[]): TaskEntry | undefined {
  const endOf = ({ task }: TaskEntry) => Date.parse(task.completionTime ?? "") || Number.MAX_SAFE_INTEGER;
  return tasks.reduce<TaskEntry | undefined>(
    (first, candidate) => (first === undefined || endOf(candidate) < endOf(first) ? candidate : first),
    undefined
  );
}
