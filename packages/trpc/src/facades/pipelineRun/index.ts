import { tektonResultAnnotations, type PipelineRun, type PipelineRunRef, type TaskRun } from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import type { TRPCContext } from "../../context/types.js";
import {
  FAILURE_EXCERPT_LINES,
  FAILURE_EXCERPT_LINE_WIDTH,
  type PipelineRunRead,
} from "../../schemas/pipelineRunObject.js";
import type { PipelineRunList } from "../../schemas/pipelineRunList.js";
import { causeReasonOf, publicCause } from "../../utils/restErrorReason/index.js";
import { listRuns, type PipelineRunListRequest } from "./list.js";
import { getLiveRun, listLiveTaskRuns, type LiveStoreClient } from "./liveStore.js";
import { LogExcerpt } from "./log.js";
import { toPipelineRunObject, toResults, toTasks, type Origin, type TaskEntry } from "./object.js";
import { RunHistory, type ReadLog } from "./runHistory.js";
import { isFailure, isInProgress, pipelineRunStatusOf } from "./status.js";

/**
 * Time limit of each run history request when the answer only adds data: the stored copy of an
 * ended live run, and the stop of a run that is not live.
 */
const OPTIONAL_READ_TIMEOUT_MS = 5_000;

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
 * PipelineRun operations over the live store and the run history (ADR 0005).
 * Live store reads use the Caller client. Run history reads use the Portal ServiceAccount
 * for each authenticated Caller: the platform has no tenants.
 * One instance serves one request.
 */
export class PipelineRunFacade {
  /** Namespaces whose run history failed in this request; no second lookup there. */
  private readonly failedHistory = new Set<string>();

  /** `logFault` gets each fault that the facade answers with less data instead of an error. */
  constructor(
    private readonly k8sClient: LiveStoreClient,
    private readonly portalUrl: string,
    private readonly logFault: FaultLog
  ) {}

  async read(ref: PipelineRunRef): Promise<PipelineRunRead> {
    const loaded = await this.load(ref);
    const tasks = toTasks(loaded.run, loaded.taskRuns);
    const object = toPipelineRunObject(loaded.run, loaded.origin, loaded.portalLink ? this.portalUrl : "");

    return {
      ...object,
      results: toResults(loaded.run),
      tasks: tasks.map(({ task }) => task),
      failureCause: isFailure(object.status) ? await failureCauseOf(object.status, tasks, loaded.readLog) : null,
    };
  }

  list(request: PipelineRunListRequest): Promise<PipelineRunList> {
    return listRuns(
      {
        k8sClient: this.k8sClient,
        portalUrl: this.portalUrl,
        openHistory: (namespace, timeoutMs) => this.openHistory(namespace, timeoutMs),
        logFault: this.logFault,
      },
      request
    );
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
  private async load(ref: PipelineRunRef): Promise<LoadedRun> {
    let live: PipelineRun | undefined;
    try {
      live = await getLiveRun(this.k8sClient, ref.namespace, ref.name);
    } catch (error) {
      if (!isPermissionDenied(error)) throw error;
      return this.archivedForCallerWithoutLiveAccess(ref, error);
    }
    if (live) {
      const archived = isInProgress(pipelineRunStatusOf(live)) ? undefined : await this.archivedCopyOf(live, ref);
      return (
        archived ?? {
          run: live,
          taskRuns: await listLiveTaskRuns(this.k8sClient, live),
          origin: "live",
          portalLink: true,
        }
      );
    }

    const history = this.openHistory(ref.namespace);
    if (!history) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: `PipelineRun '${ref.name}' is not live and TEKTON_RESULTS_URL is not configured`,
        cause: publicCause("tekton-results", "archive_not_configured"),
      });
    }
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
    return { ...archived, origin: "archived", portalLink: true };
  }

  /**
   * Each authenticated Caller reads the run history. A run that the run history does not have can be
   * live, so the 403 of the live store stays.
   */
  private async archivedForCallerWithoutLiveAccess(ref: PipelineRunRef, denied: TRPCError): Promise<LoadedRun> {
    const archived = await this.openHistory(ref.namespace)?.findByName(ref.name);
    if (!archived) throw denied;
    return { ...archived, origin: "archived", portalLink: false };
  }

  /** The cluster still has the run: a fault of the run history gives the live copy, or no excerpt. */
  private async archivedCopyOf(live: PipelineRun, ref: PipelineRunRef): Promise<LoadedRun | undefined> {
    const recordName = live.metadata.annotations?.[tektonResultAnnotations.tektonRecordRef];
    if (!recordName) return undefined;
    try {
      const history = this.openHistory(ref.namespace, OPTIONAL_READ_TIMEOUT_MS);
      const archived = await history?.findByRecordName(recordName, live.metadata.uid);
      if (!archived) return undefined;
      const readLog: ReadLog = (taskRunName, onChunk) =>
        archived.readLog(taskRunName, onChunk).catch((error: unknown) => {
          this.logFault(error, `log read of TaskRun ${ref.namespace}/${taskRunName} failed; excerpt is null`);
          return false;
        });
      return { ...archived, readLog, origin: "archived", portalLink: true };
    } catch (error) {
      this.logFault(error, `run history read of ended PipelineRun ${ref.namespace}/${ref.name} failed; live copy used`);
      return undefined;
    }
  }
}

function isPermissionDenied(error: unknown): error is TRPCError {
  return error instanceof TRPCError && causeReasonOf(error) === "permission_denied";
}

/**
 * The failed Task: the Task with status `Failed` or `Timeout` that ended first. A `Timeout` run with no
 * such Task: the `Cancelled` Task that ended first, because Tekton cancels the running TaskRuns at the timeout.
 * The failed Step: the first Step in sequence with an exit code that is not zero.
 * The excerpt: the log of that Step, else of the Task; null with no `readLog`, no stored log, or a log read
 * fault that `readLog` answers with false.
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
  const excerpt = new LogExcerpt({
    step: step ?? undefined,
    lines: FAILURE_EXCERPT_LINES,
    lineWidth: FAILURE_EXCERPT_LINE_WIDTH,
  });
  const stored = readLog ? await readLog(failed.taskRun.metadata.name, (text) => excerpt.push(text)) : false;
  return { task: failed.task.name, step, excerpt: stored ? excerpt.end() : null };
}

function firstEnded(tasks: TaskEntry[]): TaskEntry | undefined {
  const endOf = ({ task }: TaskEntry) => Date.parse(task.completionTime ?? "") || Number.MAX_SAFE_INTEGER;
  return tasks.reduce<TaskEntry | undefined>(
    (first, candidate) => (first === undefined || endOf(candidate) < endOf(first) ? candidate : first),
    undefined
  );
}
