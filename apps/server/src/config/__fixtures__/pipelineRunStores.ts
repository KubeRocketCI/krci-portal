import { randomUUID } from "node:crypto";
import type { Mock } from "vitest";
import { validateCELFilter } from "@my-project/shared";
import {
  HttpNetworkError,
  HttpStatusError,
  notConfiguredError,
} from "@my-project/trpc";
import { k8sApiError } from "@my-project/trpc/__mocks__/k8sApiError.js";
import { matchesSelector } from "./labelSelector.js";

/** Text that the fakes put into each error; no response may hold it. */
export const INTERNAL = {
  k8sBody:
    '{"kind":"Status","message":"pipelineruns.tekton.dev is forbidden: User \\"system:serviceaccount:krci:krci-portal\\""}',
  runHistoryUrl: "http://tekton-results-api-service.tekton-pipelines.svc:8080",
  fault: "decode failed at /app/node_modules/internal.js",
};

export const INTERNAL_TEXTS = [
  "system:serviceaccount",
  "tekton-results-api-service",
  "TEKTON_RESULTS_URL",
  "node_modules",
  "ECONNREFUSED",
];

export const RESULT_ANNOTATIONS = "results.tekton.dev/resultAnnotations";

export type Json = Record<string, unknown>;

export interface TaskRunFixture {
  name: string;
  pipelineTask: string;
  condition?: Json;
  startTime?: string;
  completionTime?: string;
  steps?: Json[];
  retries?: number;
  results?: { name: string; value: unknown }[];
  /** The stored log. `""`: the Log record that the watcher leaves for a log of zero bytes. */
  log?: string;
  /** A Log record whose upload failed; the run history stores no content. */
  logStoreError?: string;
  /** Owner UID of a TaskRun of an older run with the same name. */
  ownerUid?: string;
  /** A TaskRun with the name label of the run and no owner reference. */
  ownerless?: boolean;
}

export interface RunFixture {
  name: string;
  namespace?: string;
  creationTimestamp?: string;
  labels?: Record<string, string>;
  git?: Record<string, string>;
  pipeline?: string;
  spec?: Json;
  condition?: Json;
  startTime?: string;
  completionTime?: string;
  results?: { name: string; value: unknown }[];
  taskRuns?: TaskRunFixture[];
  /** Runs of custom Tasks, such as an approval: a child of the run with no TaskRun and no log. */
  customRuns?: { name: string; pipelineTask: string }[];
  /** `status.pipelineSpec`: the Tasks and finally Tasks of the run, also those with no TaskRun. */
  pipelineTasks?: { tasks: string[]; finally?: string[] };
  /** Set by the Tekton Results watcher on a live run it has stored. */
  stored?: { resultUid: string; recordUid: string };
}

export function fetchRepositoryTaskRun(
  runName: string,
  commit: unknown,
  pipelineTask = "fetch-repository"
): TaskRunFixture {
  return {
    name: `${runName}-${pipelineTask}`,
    pipelineTask,
    condition: { type: "Succeeded", status: "True", reason: "Succeeded" },
    startTime: "2026-12-10T09:00:01Z",
    completionTime: "2026-12-10T09:00:20Z",
    results: [
      { name: "commit", value: commit },
      { name: "url", value: "git@git.example.com:team/my-app.git" },
    ],
  };
}

export function pipelineRunObject(run: RunFixture): Json {
  const namespace = run.namespace ?? "edp";
  const annotations: Record<string, string> = {};
  if (run.git) annotations[RESULT_ANNOTATIONS] = JSON.stringify(run.git);
  if (run.stored) {
    annotations["results.tekton.dev/result"] =
      `${namespace}/results/${run.stored.resultUid}`;
    annotations["results.tekton.dev/record"] =
      `${namespace}/results/${run.stored.resultUid}/records/${run.stored.recordUid}`;
  }
  const pipelineTask = (name: string) => ({
    name,
    taskRef: { kind: "Task", name },
  });
  return {
    apiVersion: "tekton.dev/v1",
    kind: "PipelineRun",
    metadata: {
      name: run.name,
      namespace,
      uid: runUid(run),
      creationTimestamp: run.creationTimestamp ?? "2026-12-10T10:00:00Z",
      labels: run.labels ?? {},
      annotations,
    },
    spec: run.spec ?? {
      pipelineRef: { name: run.pipeline ?? "github-build-default" },
    },
    status: {
      ...(run.condition ? { conditions: [run.condition] } : {}),
      ...(run.startTime ? { startTime: run.startTime } : {}),
      ...(run.completionTime ? { completionTime: run.completionTime } : {}),
      ...(run.results ? { results: run.results } : {}),
      ...(run.pipelineTasks
        ? {
            pipelineSpec: {
              tasks: run.pipelineTasks.tasks.map(pipelineTask),
              ...(run.pipelineTasks.finally
                ? { finally: run.pipelineTasks.finally.map(pipelineTask) }
                : {}),
            },
          }
        : {}),
      childReferences: [
        ...(run.taskRuns ?? []).map((taskRun) => ({
          apiVersion: "tekton.dev/v1",
          kind: "TaskRun",
          name: taskRun.name,
          pipelineTaskName: taskRun.pipelineTask,
        })),
        ...(run.customRuns ?? []).map((customRun) => ({
          apiVersion: "tekton.dev/v1beta1",
          kind: "CustomRun",
          name: customRun.name,
          pipelineTaskName: customRun.pipelineTask,
        })),
      ],
    },
  };
}

function runUid(run: RunFixture): string {
  return `uid-${run.name}-${run.creationTimestamp ?? ""}`;
}

export function taskRunObject(run: RunFixture, taskRun: TaskRunFixture): Json {
  return {
    apiVersion: "tekton.dev/v1",
    kind: "TaskRun",
    metadata: {
      name: taskRun.name,
      namespace: run.namespace ?? "edp",
      uid: `uid-${taskRun.name}`,
      ownerReferences: taskRun.ownerless
        ? []
        : [
            {
              apiVersion: "tekton.dev/v1",
              kind: "PipelineRun",
              name: run.name,
              uid: taskRun.ownerUid ?? runUid(run),
            },
          ],
      labels: {
        "tekton.dev/pipelineRun": run.name,
        "tekton.dev/pipelineTask": taskRun.pipelineTask,
      },
      annotations: {},
    },
    spec: {},
    status: {
      podName: `${taskRun.name}-pod`,
      ...(taskRun.condition ? { conditions: [taskRun.condition] } : {}),
      ...(taskRun.startTime ? { startTime: taskRun.startTime } : {}),
      ...(taskRun.completionTime
        ? { completionTime: taskRun.completionTime }
        : {}),
      steps: taskRun.steps ?? [],
      ...(taskRun.results ? { results: taskRun.results } : {}),
      ...(taskRun.retries
        ? {
            retriesStatus: Array.from({ length: taskRun.retries }, () => ({
              conditions: [{ type: "Succeeded", status: "False" }],
            })),
          }
        : {}),
    },
  };
}

/** Suffix of the apiserver name generator: 5 characters of `bcdfghjklmnpqrstvwxz2456789`. */
export const GENERATED_SUFFIX = "x7k2q";

/** The apiserver answer of a create: the body with the generated name and no status. */
export function createdFromDraft(draft: {
  metadata: { generateName: string; namespace: string };
}) {
  const metadata: Record<string, unknown> = { ...draft.metadata };
  delete metadata.generateName;
  return {
    ...draft,
    metadata: {
      ...metadata,
      name: `${draft.metadata.generateName}${GENERATED_SUFFIX}`,
      uid: "0d6f3c1e-5b7a-4c2e-9f3d-2a1b4c5d6e7f",
      creationTimestamp: "2026-12-10T10:00:00Z",
    },
  };
}

export interface K8sMock {
  getResource: Mock;
  listResource: Mock;
  listAllResources?: Mock;
  createResource?: Mock;
  checkSelfSubjectAccess?: Mock;
}

export class FakeCluster {
  private runs: RunFixture[] = [];
  /** `false`: Kubernetes answers 403 to each get and list, as for a Caller with no RoleBinding. */
  callerHasRbac = true;
  getStatus: number | undefined;
  taskRunListStatus: number | undefined;

  constructor(private readonly k8s: K8sMock) {}

  add(run: RunFixture): void {
    this.runs.push(run);
  }

  install(): void {
    this.k8s.getResource.mockImplementation(
      async (config: { kind: string }, name: string, namespace: string) => {
        if (!this.callerHasRbac) throw k8sApiError(403, INTERNAL.k8sBody);
        if (this.getStatus !== undefined) {
          throw k8sApiError(this.getStatus, INTERNAL.k8sBody);
        }
        const run = this.runs.find(
          (r) => r.name === name && (r.namespace ?? "edp") === namespace
        );
        if (config.kind !== "PipelineRun" || !run) {
          throw k8sApiError(404, INTERNAL.k8sBody);
        }
        return pipelineRunObject(run);
      }
    );
    this.k8s.listResource.mockImplementation(
      async (config: { kind: string }, namespace: string, selector: string) => {
        if (!this.callerHasRbac) throw k8sApiError(403, INTERNAL.k8sBody);
        if (config.kind !== "TaskRun") throw k8sApiError(404, INTERNAL.k8sBody);
        if (this.taskRunListStatus !== undefined) {
          throw k8sApiError(this.taskRunListStatus, INTERNAL.k8sBody);
        }
        const items = this.runs
          .filter((run) => (run.namespace ?? "edp") === namespace)
          .flatMap((run) =>
            (run.taskRuns ?? []).map((taskRun) => taskRunObject(run, taskRun))
          )
          .filter((taskRun) =>
            matchesSelector(
              (taskRun.metadata as { labels: Record<string, string> }).labels,
              selector
            )
          );
        return { items, metadata: {} };
      }
    );
  }
}

interface FakeRecord {
  name: string;
  uid: string;
  create_time: string;
  update_time: string;
  data: { type: string; value: string };
}

interface LogStatus {
  isStored: boolean;
  size: number;
  errorOnStoreMsg?: string;
}

const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64");

/** Tekton Results v0.20.0 `lister/limit.go`: a page size outside this range is an error. */
const MIN_PAGE_SIZE = 5;
const MAX_PAGE_SIZE = 10_000;
const DEFAULT_PAGE_SIZE = 50;

export function runHistoryNetworkError(): HttpNetworkError {
  return new HttpNetworkError("Tekton Results", {
    cause: new Error(`connect ECONNREFUSED ${INTERNAL.runHistoryUrl}`),
  });
}

function runHistoryStatusError(status: number, statusText: string) {
  return new HttpStatusError({
    service: "Tekton Results",
    url: `${INTERNAL.runHistoryUrl}/apis/results.tekton.dev/v1alpha2`,
    status,
    statusText,
    body: INTERNAL.runHistoryUrl,
  });
}

/**
 * One page of `items` as Tekton Results v0.20.0 gives it: no page size is 50; a size out of 5 to 10000 is
 * `InvalidArgument`, HTTP 400 (`lister/lister.go`); a page token when more items exist.
 */
export function pageOf<T>(
  items: T[],
  pageSize: number | undefined,
  pageToken: string | undefined
): { page: T[]; nextPageToken: string } {
  const size = pageSize || DEFAULT_PAGE_SIZE;
  if (size < MIN_PAGE_SIZE || size > MAX_PAGE_SIZE) {
    throw runHistoryStatusError(400, "Bad Request");
  }
  const start = pageToken ? Number(atob(pageToken)) : 0;
  const end = start + size;
  return {
    page: items.slice(start, end),
    nextPageToken: end < items.length ? btoa(String(end)) : "",
  };
}

/**
 * The watcher sends no log message for a log of zero bytes, so the server never sets
 * `isStored` (`pkg/logs/writer.go` Flush, `v1alpha2/logs.go` handleReturn).
 */
function logStatusOf(taskRun: TaskRunFixture): LogStatus | undefined {
  if (taskRun.logStoreError !== undefined) {
    return { isStored: false, size: 0, errorOnStoreMsg: taskRun.logStoreError };
  }
  if (taskRun.log === undefined) return undefined;
  const size = Buffer.byteLength(taskRun.log);
  return { isStored: size > 0, size };
}

/**
 * Fake run history at the Tekton Results client boundary. It applies the
 * `a == 'b'` clauses of a filter, the order of `order_by` with the record uid
 * as tie-break in the same direction, and pages of `page_size` with a page
 * token; an unknown field path in a filter fails the request.
 */
export class FakeRunHistory {
  /** `faulty`: each request fails with an error that has no HTTP status. */
  state: "ready" | "notConfigured" | "unreachable" | "wrongUrl" | "faulty" =
    "ready";
  logsUnreachable = false;
  failWhen: ((filter: string) => boolean) | undefined;
  latencyMs = 0;
  maxInFlight = 0;
  readonly logReads: string[] = [];
  readonly recordFilters: string[] = [];
  private inFlight = 0;
  private records = new Map<string, FakeRecord[]>();
  private readonly logs = new Map<string, string>();

  archive(run: RunFixture, resultUid: string = randomUUID()): void {
    const namespace = run.namespace ?? "edp";
    const records = this.records.get(namespace) ?? [];
    const time = run.creationTimestamp ?? "2026-12-10T10:00:00Z";
    const record = (uid: string, type: string, value: unknown): FakeRecord => ({
      name: `${namespace}/results/${resultUid}/records/${uid}`,
      uid,
      create_time: time,
      update_time: time,
      data: { type, value: encode(value) },
    });
    const recordUid = run.stored?.recordUid ?? randomUUID();
    records.push(
      record(recordUid, "tekton.dev/v1.PipelineRun", pipelineRunObject(run))
    );
    for (const taskRun of run.taskRuns ?? []) {
      records.push(
        record(
          randomUUID(),
          "tekton.dev/v1.TaskRun",
          taskRunObject(run, taskRun)
        )
      );
      const status = logStatusOf(taskRun);
      if (status) {
        const logUid = randomUUID();
        records.push(
          record(logUid, "results.tekton.dev/v1alpha3.Log", {
            spec: { resource: { kind: "TaskRun", name: taskRun.name } },
            status,
          })
        );
        if (status.isStored) {
          this.logs.set(`${namespace}/${resultUid}/${logUid}`, taskRun.log!);
        }
      }
    }
    this.records.set(namespace, records);
  }

  client(namespace: string): unknown {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const fake = this;
    if (this.state === "notConfigured") {
      throw notConfiguredError("Tekton Results", "TEKTON_RESULTS_URL");
    }
    const reach = async <T>(answer: () => T): Promise<T> => {
      this.maxInFlight = Math.max(this.maxInFlight, ++this.inFlight);
      try {
        if (this.latencyMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, this.latencyMs));
        }
        if (this.state === "unreachable") throw runHistoryNetworkError();
        if (this.state === "faulty") throw new Error(INTERNAL.fault);
        return answer();
      } finally {
        this.inFlight--;
      }
    };
    const all = () => this.records.get(namespace) ?? [];
    return {
      listRecords: (
        resultUid = "-",
        {
          filter,
          orderBy,
          pageSize,
          pageToken,
        }: {
          filter?: string;
          orderBy?: string;
          pageSize?: number;
          pageToken?: string;
        } = {}
      ) =>
        reach(() => {
          if (this.state === "wrongUrl") {
            throw runHistoryStatusError(404, "Not Found");
          }
          this.recordFilters.push(filter ?? "");
          if (filter !== undefined && this.failWhen?.(filter)) {
            throw new Error(INTERNAL.fault);
          }
          const records = ordered(
            all().filter(
              (r) =>
                (resultUid === "-" ||
                  r.name.startsWith(`${namespace}/results/${resultUid}/`)) &&
                matchesFilter(r, filter)
            ),
            orderBy
          );
          const { page, nextPageToken } = pageOf(records, pageSize, pageToken);
          return { records: page, next_page_token: nextPageToken };
        }),
      getRecord: (resultUid: string, recordUid: string) =>
        reach(() => {
          const found = all().find(
            (r) =>
              r.name ===
              `${namespace}/results/${resultUid}/records/${recordUid}`
          );
          if (!found) throw runHistoryStatusError(404, "Not Found");
          return found;
        }),
      readLogContent: async (
        resultUid: string,
        logUid: string,
        onChunk: (text: string) => void
      ) => {
        fake.logReads.push(`${resultUid}/${logUid}`);
        if (fake.state === "unreachable" || fake.logsUnreachable) {
          throw new HttpNetworkError("Tekton Results");
        }
        const log = fake.logs.get(`${namespace}/${resultUid}/${logUid}`);
        if (log === undefined) throw runHistoryStatusError(404, "Not Found");
        for (let at = 0; at < log.length; at += 7)
          onChunk(log.slice(at, at + 7));
      },
    };
  }
}

/** The Tekton Results client refuses such a filter; a fake run history replaces that client. */
export function refuseUnsafeFilter(filter: string | undefined): void {
  const validation = validateCELFilter(filter ?? "");
  if (!validation.valid) {
    throw new Error(`fake run history: filter ${validation.violation}`);
  }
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

function matchesFilter(record: FakeRecord, filter: string | undefined) {
  refuseUnsafeFilter(filter);
  if (!filter) return true;
  const data = JSON.parse(
    Buffer.from(record.data.value, "base64").toString()
  ) as Json;
  return evaluateCel(filter, (clause) => {
    const match = /^(.+) == '([^']*)'$/.exec(clause);
    if (!match) throw new Error(`fake run history: clause ${clause}`);
    return fieldOf(record, data, match[1]) === match[2];
  });
}

/** CEL precedence: `&&` binds tighter than `||`. */
export function evaluateCel(
  expr: string,
  leaf: (clause: string) => boolean
): boolean {
  const or = splitTop(expr, " || ");
  if (or.length > 1) return or.some((part) => evaluateCel(part, leaf));
  const and = splitTop(expr, " && ");
  if (and.length > 1) return and.every((part) => evaluateCel(part, leaf));
  if (expr.startsWith("(") && expr.endsWith(")")) {
    return evaluateCel(expr.slice(1, -1), leaf);
  }
  return leaf(expr);
}

function fieldOf(record: FakeRecord, data: Json, path: string): unknown {
  if (path === "data_type") return record.data.type;
  const label = /^data\.metadata\.labels\['(.+)'\]$/.exec(path);
  if (label) {
    return (data.metadata as { labels?: Record<string, string> }).labels?.[
      label[1]
    ];
  }
  if (!/^data(\.\w+)+$/.test(path)) {
    throw new Error(`fake run history: field ${path}`);
  }
  return path
    .split(".")
    .slice(1)
    .reduce<unknown>((node, key) => (node as Json | undefined)?.[key], data);
}

/** Tekton Results `lister/order.go`: the `order_by` field, then the record id in the same direction. */
function ordered(records: FakeRecord[], orderBy: string | undefined) {
  const [field = "id", direction = "asc"] = (orderBy ?? "").split(" ");
  if (field !== "create_time" && field !== "id") {
    throw new Error(`fake run history: order ${orderBy}`);
  }
  const sign = direction.toLowerCase() === "desc" ? -1 : 1;
  const time = (r: FakeRecord) =>
    field === "create_time" ? Date.parse(r.create_time) : 0;
  return [...records].sort(
    (a, b) => sign * (time(a) - time(b) || a.uid.localeCompare(b.uid))
  );
}
