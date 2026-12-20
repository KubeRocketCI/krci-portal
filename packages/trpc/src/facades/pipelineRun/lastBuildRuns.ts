import { pipelineType, type PipelineRun } from "@my-project/shared";
import type { PipelineRunBasic } from "../../schemas/pipelineRunObject.js";
import type { RunHistoryState } from "../../schemas/pipelineRunList.js";
import { mapWithConcurrency } from "../../utils/mapWithConcurrency/index.js";
import { causeReasonOf, type RestErrorReason } from "../../utils/restErrorReason/index.js";
import { readRunPage, type ListStores, type OpenHistory } from "./list.js";
import { withSharedLists } from "./liveStore.js";
import { findNewestRun } from "./newerRun.js";

export const LAST_BUILD_RUN_CONCURRENCY = 8;

/** No run history read of the call starts after this time; the call gives live runs only. */
export const LAST_BUILD_RUNS_HISTORY_BUDGET_MS = 15_000;

export interface LastBuildRuns {
  /** By Branch resource name. Null: no Build run, or a run that the lookup could not read. */
  runs: Map<string, PipelineRunBasic | null>;
  archive: RunHistoryState;
}

const LOST_RUN_REASONS: ReadonlySet<unknown> = new Set<RestErrorReason>([
  "pipelinerun_not_found",
  "archive_not_configured",
  "archive_unreachable",
]);

/**
 * The newest Build run of each Branch resource, as `readBasic` gives it. A fault of the live store ends the call.
 * The first run history that does not answer, or the time limit of the call, ends the run history reads of the call:
 * later Branches get live runs only.
 */
export async function readLastBuildRuns(
  stores: ListStores,
  readBasic: (name: string, openHistory: OpenHistory) => Promise<PipelineRunBasic>,
  namespace: string,
  branchResources: readonly string[]
): Promise<LastBuildRuns> {
  const deadline = Date.now() + LAST_BUILD_RUNS_HISTORY_BUDGET_MS;
  let historyUnreachable = false;
  let historyNotConfigured = false;
  const openHistory: OpenHistory = (historyNamespace, timeoutMs) => {
    if (!historyUnreachable && Date.now() > deadline) {
      historyUnreachable = true;
      stores.logFault(
        new Error("time limit of the call"),
        `run history reads for Branches of namespace '${namespace}' stopped; live runs only`
      );
    }
    return historyUnreachable ? undefined : stores.openHistory(historyNamespace, timeoutMs);
  };
  const lookupStores: ListStores = { ...stores, k8sClient: withSharedLists(stores.k8sClient), openHistory };

  const lastBuildRun = async (branchResource: string): Promise<PipelineRunBasic | null> => {
    const run = await findNewestRun(
      async (cursor) => {
        const page = await readRunPage(
          lookupStores,
          { namespace, type: pipelineType.build, limit: 1, cursor },
          { branch: branchResource }
        );
        historyUnreachable ||= page.archive === "unreachable";
        historyNotConfigured ||= page.archive === "notConfigured";
        return page;
      },
      stores.logFault,
      `Build runs of Branch ${namespace}/${branchResource}`
    );
    return run ? readNewest(run) : null;
  };

  const readNewest = async (run: PipelineRun): Promise<PipelineRunBasic | null> => {
    try {
      return await readBasic(run.metadata.name, openHistory);
    } catch (error) {
      const reason = causeReasonOf(error);
      if (!LOST_RUN_REASONS.has(reason)) throw error;
      if (reason === "archive_unreachable") {
        historyUnreachable = true;
      } else {
        stores.logFault(error, `read of Build run ${namespace}/${run.metadata.name} failed; last Build run is null`);
      }
      return null;
    }
  };

  const found = await mapWithConcurrency(branchResources, LAST_BUILD_RUN_CONCURRENCY, lastBuildRun);
  let archive: RunHistoryState = "ready";
  if (historyUnreachable) archive = "unreachable";
  else if (historyNotConfigured) archive = "notConfigured";
  return { runs: new Map(branchResources.map((resource, i) => [resource, found[i]])), archive };
}
