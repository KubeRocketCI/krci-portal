import {
  buildAnnotationClause,
  buildResultStatusClause,
  pipelineRunLabels,
  RECORD_TYPES,
  tektonResultAnnotations,
  toCELStringLiteral,
  type PipelineRun,
  type TektonResultStatus,
} from "@my-project/shared";
import type { PipelineRunObject, PipelineRunStatus } from "../../schemas/pipelineRunObject.js";
import { environmentLabelOf, type PipelineRunListInput } from "../../schemas/pipelineRunList.js";
import { afterPlaceClause, type RunHistoryPlace } from "./runHistory.js";
import { isoOfUs } from "./runTime.js";

/** `branch` is a CodebaseBranch name, not a Git branch name. */
export interface RunQuery {
  project?: string;
  type?: string;
  branch?: string;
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
  deployment,
  environment,
  changeNumber,
  author,
  status,
}: Omit<PipelineRunListInput, "limit" | "cursor">): RunQuery {
  return {
    project,
    type,
    deployment,
    environment:
      deployment !== undefined && environment !== undefined ? environmentLabelOf(deployment, environment) : undefined,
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
    ...(status ? [buildResultStatusClause([status])] : []),
    ...(bound && "after" in bound ? [afterPlaceClause(bound.after)] : []),
    ...(bound && "untilUs" in bound ? [`create_time <= timestamp(${toCELStringLiteral(isoOfUs(bound.untilUs))})`] : []),
  ].join(" && ");
}

/** The rules that the live selector does not hold. */
export function matchesLiveRun(query: RunQuery, run: PipelineRun, objectOf: () => PipelineRunObject): boolean {
  return (
    (query.branch === undefined || run.metadata.labels?.[pipelineRunLabels.codebaseBranch] === query.branch) &&
    matchesObject(query, objectOf)
  );
}

export function matchesObject(query: RunQuery, objectOf: () => PipelineRunObject): boolean {
  if (query.changeNumber === undefined && query.author === undefined && query.status === undefined) return true;
  const object = objectOf();
  return (
    (query.changeNumber === undefined || object.changeNumber === query.changeNumber) &&
    (query.author === undefined || object.author === query.author) &&
    (query.status === undefined || object.status === query.status)
  );
}
