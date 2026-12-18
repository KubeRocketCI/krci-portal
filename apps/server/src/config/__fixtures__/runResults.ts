import type { TektonResultStatus } from "@my-project/shared";
import { notConfiguredError } from "@my-project/trpc";
import {
  INTERNAL,
  pageOf,
  refuseUnsafeFilter,
  runHistoryNetworkError,
  type Json,
} from "./pipelineRunStores.js";

export interface LabelledRunFixture {
  name: string;
  namespace?: string;
  creationTimestamp: string;
  project?: string;
  type?: string;
  branchResource?: string;
  deployment?: string;
  environment?: string;
  rerunOf?: string;
  cdStageDeploy?: string;
  applicationsPayload?: string;
  git?: Record<string, string>;
  pipeline?: string;
  /** No condition: a run that has not started. */
  condition?: { status: string; reason?: string; message?: string };
  startTime?: string;
  completionTime?: string;
}

export interface ArchivedRunFixture extends LabelledRunFixture {
  /**
   * `UNKNOWN` is the zero value: the Result summary has no `status` key.
   * A number is a value outside the enum: the API gives it as a number.
   */
  status: TektonResultStatus | number;
  /** Result `create_time`: the run history creates the Result when the first Task ends. */
  createTime?: string;
  /** The watcher only puts the lineage label in Result annotations if configured to summarize it. */
  summarizeRerunOf?: boolean;
  summarizeCdStageDeploy?: boolean;
}

export function labelsOf(
  run: LabelledRunFixture,
  { rerunOf = true, cdStageDeploy = true } = {}
): Record<string, string> {
  return Object.fromEntries(
    [
      ["app.edp.epam.com/codebase", run.project],
      ["app.edp.epam.com/pipelinetype", run.type],
      ["app.edp.epam.com/codebasebranch", run.branchResource],
      ["app.edp.epam.com/cdpipeline", run.deployment],
      ["app.edp.epam.com/cdstage", run.environment],
      ["tekton.dev/pipeline", run.pipeline ?? "github-review"],
      ["dashboard.tekton.dev/rerunOf", rerunOf ? run.rerunOf : undefined],
      [
        "app.edp.epam.com/cdstagedeploy",
        cdStageDeploy ? run.cdStageDeploy : undefined,
      ],
    ].filter((entry): entry is [string, string] => entry[1] !== undefined)
  );
}

interface FakeResult {
  uid: string;
  name: string;
  create_time: string;
  update_time: string;
  annotations: Record<string, string>;
  summary: Json;
}

/**
 * An unknown clause fails the request, as the server does.
 * A Result with no end time fails the `summary.end_time` clause, as a NULL does in SQL.
 */
export class FakeRunResults {
  state: "ready" | "notConfigured" | "unreachable" | "faulty" = "ready";
  failFilterContaining: string | undefined;
  emptyPagesWithToken = false;
  private results = new Map<string, FakeResult[]>();
  readonly pageSizes: number[] = [];

  archive(...runs: ArchivedRunFixture[]): void {
    for (const run of runs) {
      const namespace = run.namespace ?? "edp";
      const results = this.results.get(namespace) ?? [];
      const createTime = run.createTime ?? run.creationTimestamp;
      results.push({
        uid: `00000000-0000-4000-8000-${String(results.length).padStart(12, "0")}`,
        name: `${namespace}/results/res-${run.name}`,
        create_time: createTime,
        update_time: run.completionTime ?? createTime,
        annotations: {
          "object.metadata.name": run.name,
          ...labelsOf(run, {
            rerunOf: run.summarizeRerunOf === true,
            cdStageDeploy: run.summarizeCdStageDeploy === true,
          }),
          ...run.git,
        },
        summary: {
          record: `${namespace}/results/res-${run.name}/records/rec-${run.name}`,
          type: "tekton.dev/v1.PipelineRun",
          ...(run.status === "UNKNOWN" ? {} : { status: run.status }),
          start_time: run.startTime,
          end_time: run.completionTime,
        },
      });
      this.results.set(namespace, results);
    }
  }

  client(namespace: string): unknown {
    if (this.state === "notConfigured") {
      throw notConfiguredError("Tekton Results", "TEKTON_RESULTS_URL");
    }
    return {
      listResults: async ({
        filter,
        pageSize,
        pageToken,
        orderBy,
      }: {
        filter?: string;
        pageSize?: number;
        pageToken?: string;
        orderBy?: string;
      } = {}) => {
        if (this.state === "unreachable") throw runHistoryNetworkError();
        if (this.state === "faulty") throw new Error(INTERNAL.fault);
        if (
          this.failFilterContaining &&
          filter?.includes(this.failFilterContaining)
        ) {
          throw runHistoryNetworkError();
        }
        if (orderBy !== "create_time desc") {
          throw new Error(`fake run history: order ${orderBy}`);
        }
        refuseUnsafeFilter(filter);
        this.pageSizes.push(pageSize ?? 0);
        if (this.emptyPagesWithToken) {
          return { results: [], next_page_token: btoa("0") };
        }
        const matching = (this.results.get(namespace) ?? [])
          .filter((result) => matchesResultFilter(result, filter))
          .sort(
            (a, b) =>
              Number(usOf(b.create_time) - usOf(a.create_time)) ||
              (a.uid < b.uid ? 1 : a.uid > b.uid ? -1 : 0)
          );
        const { page, nextPageToken } = pageOf(matching, pageSize, pageToken);
        return { results: page, next_page_token: nextPageToken };
      },
    };
  }
}

/** The run history keeps microseconds. */
function usOf(time: string): bigint {
  const [seconds, fraction = ""] = time.replace("Z", "").split(".");
  return (
    BigInt(Date.parse(`${seconds}Z`)) * 1000n +
    BigInt(fraction.padEnd(6, "0").slice(0, 6))
  );
}

function splitTop(expr: string, separator: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let start = 0;
  for (let at = 0; at < expr.length; at++) {
    const char = expr[at];
    if (char === "'") quoted = !quoted;
    if (quoted) continue;
    if (char === "(") depth++;
    if (char === ")") depth--;
    if (depth === 0 && expr.startsWith(separator, at)) {
      parts.push(expr.slice(start, at));
      start = at + separator.length;
    }
  }
  return [...parts, expr.slice(start)];
}

/** Tekton Results CEL compares `summary.status` as the number of the proto enum. */
const RESULT_STATUS_NUMBER: Record<TektonResultStatus, number> = {
  UNKNOWN: 0,
  SUCCESS: 1,
  FAILURE: 2,
  TIMEOUT: 3,
  CANCELLED: 4,
};

function matchesExpr(result: FakeResult, expr: string): boolean {
  const or = splitTop(expr, " || ");
  if (or.length > 1) return or.some((part) => matchesExpr(result, part));
  const and = splitTop(expr, " && ");
  if (and.length > 1) return and.every((part) => matchesExpr(result, part));
  if (expr.startsWith("(") && expr.endsWith(")")) {
    return matchesExpr(result, expr.slice(1, -1));
  }
  const annotation = /^annotations\["(.+)"\] == '([^']*)'$/.exec(expr);
  if (annotation) return result.annotations[annotation[1]] === annotation[2];
  const type = /^summary\.type == '([^']*)'$/.exec(expr);
  if (type) return result.summary.type === type[1];
  const status = /^summary\.status (==|>) ([A-Z]+)$/.exec(expr);
  if (status && status[2] in RESULT_STATUS_NUMBER) {
    const stored = result.summary.status ?? "UNKNOWN";
    const value =
      typeof stored === "number"
        ? stored
        : RESULT_STATUS_NUMBER[stored as TektonResultStatus];
    const constant = RESULT_STATUS_NUMBER[status[2] as TektonResultStatus];
    return status[1] === "==" ? value === constant : value > constant;
  }
  const ended = /^summary\.end_time > timestamp\('([^']+)'\)$/.exec(expr);
  if (ended) {
    const endTime = result.summary.end_time as string | undefined;
    return endTime !== undefined && usOf(endTime) > usOf(ended[1]);
  }
  const time = /^create_time (<|<=|==|>) timestamp\('([^']+)'\)$/.exec(expr);
  if (time) {
    const [created, bound] = [usOf(result.create_time), usOf(time[2])];
    if (time[1] === "<") return created < bound;
    if (time[1] === "==") return created === bound;
    return time[1] === "<=" ? created <= bound : created > bound;
  }
  const uid = /^uid (<|>) '([^']+)'$/.exec(expr);
  if (uid) return uid[1] === "<" ? result.uid < uid[2] : result.uid > uid[2];
  throw new Error(`fake run history: clause ${expr}`);
}

function matchesResultFilter(result: FakeResult, filter?: string): boolean {
  return !filter || matchesExpr(result, filter);
}
