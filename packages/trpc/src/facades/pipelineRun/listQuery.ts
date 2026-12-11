import {
  buildAnnotationClause,
  buildResultStatusClause,
  getStageResourceName,
  isSafeCELStringContent,
  pipelineRunLabels,
  RECORD_TYPES,
  tektonResultAnnotations,
  toCELStringLiteral,
  type PipelineRun,
  type TektonResultStatus,
} from "@my-project/shared";
import type { PipelineRunObject, PipelineRunStatus } from "../../schemas/pipelineRunObject.js";
import type { PipelineRunListInput } from "../../schemas/pipelineRunList.js";
import { afterPlaceClause, type RunHistoryPlace } from "./runHistory.js";
import { isoOfUs } from "./runTime.js";

/** `branch` is a CodebaseBranch name, not a Git branch name. `environment` is a Stage resource name. */
export interface RunQuery {
  project?: string;
  type?: string;
  branch?: string;
  sourceBranch?: string;
  deployment?: string;
  environment?: string;
  changeNumber?: string;
  author?: string;
  status?: PipelineRunStatus;
}

/** `branch` stays empty: the CodebaseBranch name comes from the lookup of the Git branch. */
export function runQueryOf({
  project,
  type,
  sourceBranch,
  deployment,
  environment,
  changeNumber,
  author,
  status,
}: Omit<PipelineRunListInput, "limit" | "cursor">): RunQuery {
  return {
    project,
    type,
    sourceBranch,
    deployment,
    environment:
      deployment !== undefined && environment !== undefined ? getStageResourceName(deployment, environment) : undefined,
    changeNumber,
    author,
    status,
  };
}

type LabelFilter = "project" | "type" | "branch" | "deployment" | "environment";

/** The watcher `-summary_labels` copies these run labels into the Result annotations. Order: the order of the clauses. */
const LABEL_FILTERS: [LabelFilter, string][] = [
  ["project", pipelineRunLabels.codebase],
  ["type", pipelineRunLabels.pipelineType],
  ["branch", pipelineRunLabels.codebaseBranch],
  ["deployment", pipelineRunLabels.cdPipeline],
  ["environment", pipelineRunLabels.cdStage],
];

/** The run history stores only ended runs. */
const RUN_HISTORY_STATUS: Partial<Record<PipelineRunStatus, TektonResultStatus>> = {
  Succeeded: "SUCCESS",
  Failed: "FAILURE",
  Timeout: "TIMEOUT",
  Cancelled: "CANCELLED",
  Unknown: "UNKNOWN",
};

function labelFilters(query: RunQuery, filters: readonly LabelFilter[]): [string, string][] {
  return LABEL_FILTERS.filter(([filter]) => filters.includes(filter) && query[filter] !== undefined).map(
    ([filter, label]) => [label, query[filter] as string]
  );
}

/** No `branch`: the CodebaseBranch name is known after the list. */
export function liveSelectorOf(query: RunQuery): string {
  return labelFilters(query, ["project", "type", "deployment", "environment"])
    .map(([label, value]) => `${label}=${value}`)
    .join(",");
}

/** `false`: the run history has no run with this status. */
export function asksRunHistory(query: RunQuery): boolean {
  return query.status === undefined || RUN_HISTORY_STATUS[query.status] !== undefined;
}

/**
 * CEL filter on the PipelineRun Results. Each value must be safe in a CEL literal; the input schema checks it.
 * `bound`: only Results at or before `untilUs`, or after `after` in the order of Tekton Results.
 */
export function runHistoryFilterOf(query: RunQuery, bound?: { untilUs: number } | { after: RunHistoryPlace }): string {
  const status = query.status && RUN_HISTORY_STATUS[query.status];
  return [
    `summary.type == ${toCELStringLiteral(RECORD_TYPES.PIPELINE_RUN)}`,
    ...labelFilters(query, ["project", "type", "branch", "deployment", "environment"]).map(([label, value]) =>
      buildAnnotationClause(label, value)
    ),
    ...(query.changeNumber !== undefined
      ? [buildAnnotationClause(tektonResultAnnotations.gitChangeNumber, query.changeNumber)]
      : []),
    ...(query.author !== undefined ? [buildAnnotationClause(tektonResultAnnotations.gitAuthor, query.author)] : []),
    ...sourceBranchClauses(query.sourceBranch),
    ...(status ? [buildResultStatusClause([status])] : []),
    ...(bound && "after" in bound ? [afterPlaceClause(bound.after)] : []),
    ...(bound && "untilUs" in bound ? [`create_time <= timestamp(${toCELStringLiteral(isoOfUs(bound.untilUs))})`] : []),
  ].join(" && ");
}

/**
 * The clause also selects a run with that Git branch and no source branch; `matchesObject` drops it.
 * A branch name that a CEL literal cannot hold, such as one with a quote, gets no clause.
 */
function sourceBranchClauses(sourceBranch: string | undefined): string[] {
  return sourceBranch !== undefined && isSafeCELStringContent(sourceBranch)
    ? [buildAnnotationClause(tektonResultAnnotations.gitBranch, sourceBranch)]
    : [];
}

/** The rules that the live selector does not hold. */
export function matchesLiveRun(query: RunQuery, run: PipelineRun, objectOf: () => PipelineRunObject): boolean {
  return (
    (query.branch === undefined || run.metadata.labels?.[pipelineRunLabels.codebaseBranch] === query.branch) &&
    matchesObject(query, objectOf)
  );
}

/** Not `branch` and `environment`: `RunQuery` holds a resource name, the object a Git branch and a Stage name. */
const OBJECT_FILTERS = ["sourceBranch", "changeNumber", "author", "status"] as const;

export function matchesObject(query: RunQuery, objectOf: () => PipelineRunObject): boolean {
  if (OBJECT_FILTERS.every((filter) => query[filter] === undefined)) return true;
  const object = objectOf();
  return OBJECT_FILTERS.every((filter) => query[filter] === undefined || object[filter] === query[filter]);
}
