import {
  buildAnnotationClause,
  getPipelineRunAnnotation,
  getPipelineRunStatus,
  isHistoryPipelineRun,
  isSafeCELStringContent,
  pipelineType,
  tektonResultAnnotations,
  type AgentReviewRuns,
  type CodebaseRef,
  type MergeRequest,
  type PipelineRun,
  type ReviewRun,
  type ReviewRunHistory,
} from "@my-project/shared";
import type { CustomSession } from "../../context/types.js";
import { liveSelectorOf, runHistoryFilterOf, type RunQuery } from "../../facades/pipelineRun/listQuery.js";
import { listLiveRuns } from "../../facades/pipelineRun/liveStore.js";
import { byRunName, mergeRuns } from "../../facades/pipelineRun/merge.js";
import { RunHistory } from "../../facades/pipelineRun/runHistory.js";
import { K8sClient } from "../k8s/index.js";
import {
  createTektonResultsClient,
  TEKTON_RESULTS_SERVICE_NAME,
  type TektonResultsClient,
} from "../tektonResults/index.js";
import { httpUrlOf } from "../../utils/httpUrl/index.js";
import type { ReviewRunQuery, ReviewRunSource } from "./source.js";

/**
 * One page, newest first, of the issue branch in the Codebase; older runs are not shown.
 * A branch name unsafe in a CEL literal reads the page of the whole Codebase.
 */
const HISTORY_PAGE_SIZE = 50;

/** Shorter than the 15 s poll of the Agent detail: a slow Tekton Results must not hold back the live runs. */
const HISTORY_TIMEOUT_MS = 5_000;

/** A failed history read of one Codebase is logged at most once per interval. */
const ERROR_LOG_INTERVAL_MS = 60_000;

function durationMsOf(startTime: string | undefined, completionTime: string | undefined): number | null {
  if (!startTime || !completionTime) return null;
  const durationMs = Date.parse(completionTime) - Date.parse(startTime);
  return Number.isFinite(durationMs) && durationMs >= 0 ? durationMs : null;
}

function toReviewRun(pipelineRun: PipelineRun): ReviewRun {
  const { phase, reason } = getPipelineRunStatus(pipelineRun);
  const { startTime, completionTime } = pipelineRun.status ?? {};
  return {
    name: pipelineRun.metadata.name,
    namespace: pipelineRun.metadata.namespace ?? "",
    status: { phase, reason },
    startedAt: startTime ?? null,
    durationMs: durationMsOf(startTime, completionTime),
    commit: getPipelineRunAnnotation(pipelineRun, tektonResultAnnotations.gitCommitSha) ?? null,
    origin: isHistoryPipelineRun(pipelineRun) ? "history" : "live",
  };
}

/** An unsafe branch name gets no branch clause; `groupByMergeRequest` keeps the issue branch. */
function historyFilterOf(query: RunQuery, issueBranch: string): string {
  return [
    runHistoryFilterOf(query),
    ...(isSafeCELStringContent(issueBranch)
      ? [buildAnnotationClause(tektonResultAnnotations.gitBranch, issueBranch)]
      : []),
  ].join(" && ");
}

/** `runs` newest first (`mergeRuns`). The newest run of a change number gives the link and the target branch of its merge request. */
function groupByMergeRequest(runs: PipelineRun[], issueBranch: string): MergeRequest[] {
  const runsByNumber = new Map<string, PipelineRun[]>();
  for (const run of runs) {
    if (getPipelineRunAnnotation(run, tektonResultAnnotations.gitBranch) !== issueBranch) continue;
    const number = getPipelineRunAnnotation(run, tektonResultAnnotations.gitChangeNumber);
    if (!number) continue;
    const group = runsByNumber.get(number);
    if (group) group.push(run);
    else runsByNumber.set(number, [run]);
  }

  return [...runsByNumber].map(([number, group]) => {
    const [newest] = group;
    return {
      number,
      url: httpUrlOf(getPipelineRunAnnotation(newest, tektonResultAnnotations.gitChangeUrl)),
      sourceBranch: issueBranch,
      targetBranch: getPipelineRunAnnotation(newest, tektonResultAnnotations.gitTargetBranch) ?? null,
      title: null,
      state: null,
      draft: null,
      reviewRuns: group.map(toReviewRun),
    };
  });
}

/** Live PipelineRuns are read with the session `idToken`; history with the portal ServiceAccount token of the Tekton Results client. */
export class TektonReviewRunSource implements ReviewRunSource {
  private readonly errorLoggedAt = new Map<string, number>();

  constructor(
    private readonly k8sClientOf: (session: CustomSession) => Pick<K8sClient, "listAllResources"> = (session) =>
      new K8sClient(session),
    private readonly historyClientOf: (namespace: string) => TektonResultsClient = (namespace) =>
      createTektonResultsClient(namespace, { timeoutMs: HISTORY_TIMEOUT_MS })
  ) {}

  async listReviewRuns(session: CustomSession, { codebase, issueBranch }: ReviewRunQuery): Promise<AgentReviewRuns> {
    const query: RunQuery = { project: codebase.name, type: pipelineType.review };
    const live = await listLiveRuns(this.k8sClientOf(session), codebase.namespace, liveSelectorOf(query));
    const { history, runs } = await this.listHistory(codebase, query, issueBranch);

    return { mergeRequests: groupByMergeRequest(mergeRuns(live, runs, byRunName), issueBranch), history };
  }

  /** Never rejects. */
  private async listHistory(
    codebase: CodebaseRef,
    query: RunQuery,
    issueBranch: string
  ): Promise<{ history: ReviewRunHistory; runs: PipelineRun[] }> {
    try {
      const runHistory = RunHistory.open(codebase.namespace, {
        clientOf: (namespace) => this.historyClientOf(namespace),
        logFault: () => {},
      });
      if (!runHistory) return { history: "notConfigured", runs: [] };
      const { runs } = await runHistory.listRuns({
        filter: historyFilterOf(query, issueBranch),
        pageSize: HISTORY_PAGE_SIZE,
      });
      return { history: "ready", runs };
    } catch (error) {
      this.logUnreachable(codebase, error);
      return { history: "unreachable", runs: [] };
    }
  }

  private logUnreachable(codebase: CodebaseRef, error: unknown): void {
    const key = `${codebase.namespace}/${codebase.name}`;
    const now = Date.now();
    const last = this.errorLoggedAt.get(key);
    if (last !== undefined && now - last < ERROR_LOG_INTERVAL_MS) return;
    this.errorLoggedAt.set(key, now);
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[${TEKTON_RESULTS_SERVICE_NAME}] unreachable: review runs of ${key}: ${message}`);
  }
}
