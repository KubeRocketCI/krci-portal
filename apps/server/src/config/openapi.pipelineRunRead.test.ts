import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Fastify, { type FastifyInstance } from "fastify";
import {
  HttpNetworkError,
  HttpStatusError,
  notConfiguredError,
} from "@my-project/trpc";
import { k8sApiError } from "@my-project/trpc/__mocks__/k8sApiError.js";
import { mockSession } from "@my-project/trpc/__mocks__/session.js";
import { createRegisterOpenApiOptions } from "./__fixtures__/registerOpenApiOptions.js";

const k8s = vi.hoisted(() => ({
  KubeConfig: {},
  getResource: vi.fn(),
  listResource: vi.fn(),
  getSelfSubjectReview: vi.fn(),
}));

vi.mock("@my-project/trpc/clients/k8s/index.js", () => ({
  K8sClient: Object.assign(
    vi.fn(function () {
      return k8s;
    }),
    { fromToken: vi.fn(() => k8s) }
  ),
}));

const runHistoryPort = vi.hoisted(() => ({
  clientOf: ((): unknown => {
    throw new Error("no run history in this test");
  }) as (namespace: string) => unknown,
}));

vi.mock(
  "@my-project/trpc/clients/tektonResults/index.js",
  async (importActual) => ({
    ...(await importActual<object>()),
    createTektonResultsClient: (namespace: string) =>
      runHistoryPort.clientOf(namespace),
  })
);

import { registerOpenApi } from "./openapi.js";
import { genRequestId, registerServerErrors } from "./serverErrors.js";

/** Text that the fakes put into each error; no response may hold it. */
const INTERNAL = {
  k8sBody:
    '{"kind":"Status","message":"pipelineruns.tekton.dev is forbidden: User \\"system:serviceaccount:krci:krci-portal\\""}',
  runHistoryUrl: "http://tekton-results-api-service.tekton-pipelines.svc:8080",
  fault: "decode failed at /app/node_modules/internal.js",
};

const SHA = "0123456789abcdef0123456789abcdef01234567";
const RESULT_ANNOTATIONS = "results.tekton.dev/resultAnnotations";

type Json = Record<string, unknown>;

interface TaskRunFixture {
  name: string;
  pipelineTask: string;
  condition?: Json;
  startTime?: string;
  completionTime?: string;
  steps?: Json[];
  retries?: number;
  log?: string;
  /** Owner UID of a TaskRun of an older run with the same name. */
  ownerUid?: string;
  /** A TaskRun with the name label of the run and no owner reference. */
  ownerless?: boolean;
}

interface RunFixture {
  name: string;
  namespace?: string;
  creationTimestamp?: string;
  labels?: Record<string, string>;
  git?: Record<string, string>;
  pipeline?: string;
  condition?: Json;
  startTime?: string;
  completionTime?: string;
  results?: { name: string; value: unknown }[];
  taskRuns?: TaskRunFixture[];
  /** Set by the Tekton Results watcher on a live run it has stored. */
  stored?: { resultUid: string; recordUid: string };
}

function pipelineRunObject(run: RunFixture): Json {
  const namespace = run.namespace ?? "edp";
  const annotations: Record<string, string> = {};
  if (run.git) annotations[RESULT_ANNOTATIONS] = JSON.stringify(run.git);
  if (run.stored) {
    annotations["results.tekton.dev/result"] =
      `${namespace}/results/${run.stored.resultUid}`;
    annotations["results.tekton.dev/record"] =
      `${namespace}/results/${run.stored.resultUid}/records/${run.stored.recordUid}`;
  }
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
    spec: { pipelineRef: { name: run.pipeline ?? "github-build-default" } },
    status: {
      ...(run.condition ? { conditions: [run.condition] } : {}),
      ...(run.startTime ? { startTime: run.startTime } : {}),
      ...(run.completionTime ? { completionTime: run.completionTime } : {}),
      ...(run.results ? { results: run.results } : {}),
      childReferences: (run.taskRuns ?? []).map((taskRun) => ({
        apiVersion: "tekton.dev/v1",
        kind: "TaskRun",
        name: taskRun.name,
        pipelineTaskName: taskRun.pipelineTask,
      })),
    },
  };
}

function runUid(run: RunFixture): string {
  return `uid-${run.name}-${run.creationTimestamp ?? ""}`;
}

function taskRunObject(run: RunFixture, taskRun: TaskRunFixture): Json {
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

class FakeCluster {
  private runs: RunFixture[] = [];
  /** `false`: Kubernetes answers 403 to each get and list, as for a Caller with no RoleBinding. */
  callerHasRbac = true;
  getStatus: number | undefined;
  taskRunListStatus: number | undefined;

  add(run: RunFixture): void {
    this.runs.push(run);
  }

  install(): void {
    k8s.getResource.mockImplementation(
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
    k8s.listResource.mockImplementation(
      async (config: { kind: string }, namespace: string, selector: string) => {
        if (!this.callerHasRbac) throw k8sApiError(403, INTERNAL.k8sBody);
        if (config.kind !== "TaskRun") throw k8sApiError(404, INTERNAL.k8sBody);
        if (this.taskRunListStatus !== undefined) {
          throw k8sApiError(this.taskRunListStatus, INTERNAL.k8sBody);
        }
        const items = this.runs
          .filter(
            (run) =>
              (run.namespace ?? "edp") === namespace &&
              selector === `tekton.dev/pipelineRun=${run.name}`
          )
          .flatMap((run) =>
            (run.taskRuns ?? []).map((taskRun) => taskRunObject(run, taskRun))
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

const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64");

/**
 * Fake run history at the Tekton Results client boundary. It applies the
 * `a == 'b'` clauses of a filter and `create_time` order; an unknown field
 * path in a filter fails the request.
 */
class FakeRunHistory {
  /** `faulty`: each request fails with an error that has no HTTP status. */
  state: "ready" | "notConfigured" | "unreachable" | "wrongUrl" | "faulty" =
    "ready";
  logsUnreachable = false;
  private records = new Map<string, FakeRecord[]>();
  readonly logs = new Map<string, string>();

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
      if (taskRun.log !== undefined) {
        const logUid = randomUUID();
        records.push(
          record(logUid, "results.tekton.dev/v1alpha3.Log", {
            spec: { resource: { kind: "TaskRun", name: taskRun.name } },
            status: { isStored: true, size: taskRun.log.length },
          })
        );
        this.logs.set(`${namespace}/${resultUid}/${logUid}`, taskRun.log);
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
      if (this.state === "unreachable") {
        throw new HttpNetworkError("Tekton Results", {
          cause: new Error(`connect ECONNREFUSED ${INTERNAL.runHistoryUrl}`),
        });
      }
      if (this.state === "faulty") throw new Error(INTERNAL.fault);
      return answer();
    };
    const notFound = () =>
      new HttpStatusError({
        service: "Tekton Results",
        url: `${INTERNAL.runHistoryUrl}/apis/results.tekton.dev/v1alpha2`,
        status: 404,
        statusText: "Not Found",
        body: INTERNAL.runHistoryUrl,
      });
    const all = () => this.records.get(namespace) ?? [];
    return {
      listRecords: (
        resultUid = "-",
        { filter, orderBy }: { filter?: string; orderBy?: string } = {}
      ) =>
        reach(() => {
          if (this.state === "wrongUrl") throw notFound();
          const records = all().filter(
            (r) =>
              (resultUid === "-" ||
                r.name.startsWith(`${namespace}/results/${resultUid}/`)) &&
              matchesFilter(r, filter)
          );
          return { records: ordered(records, orderBy), next_page_token: "" };
        }),
      getRecord: (resultUid: string, recordUid: string) =>
        reach(() => {
          const found = all().find(
            (r) =>
              r.name ===
              `${namespace}/results/${resultUid}/records/${recordUid}`
          );
          if (!found) throw notFound();
          return found;
        }),
      readLogContent: async (
        resultUid: string,
        logUid: string,
        onChunk: (text: string) => void
      ) => {
        if (fake.state === "unreachable" || fake.logsUnreachable) {
          throw new HttpNetworkError("Tekton Results");
        }
        const log = fake.logs.get(`${namespace}/${resultUid}/${logUid}`);
        if (log === undefined) throw notFound();
        for (let at = 0; at < log.length; at += 7)
          onChunk(log.slice(at, at + 7));
      },
    };
  }
}

function matchesFilter(record: FakeRecord, filter: string | undefined) {
  if (!filter) return true;
  const data = JSON.parse(
    Buffer.from(record.data.value, "base64").toString()
  ) as Json;
  return filter.split(" && ").every((clause) => {
    const match = /^(.+) == '([^']*)'$/.exec(clause);
    if (!match) throw new Error(`fake run history: clause ${clause}`);
    return fieldOf(record, data, match[1]) === match[2];
  });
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

function ordered(records: FakeRecord[], orderBy: string | undefined) {
  if (!orderBy) return records;
  const [field, direction] = orderBy.split(" ");
  if (field !== "create_time") {
    throw new Error(`fake run history: order ${orderBy}`);
  }
  const sign = direction === "desc" ? -1 : 1;
  return [...records].sort(
    (a, b) => sign * (Date.parse(a.create_time) - Date.parse(b.create_time))
  );
}

interface ErrorBody {
  error: { code: string; reason?: string; message: string };
}

let app: FastifyInstance;
let cluster: FakeCluster;
let history: FakeRunHistory;
let logLines: string[];

beforeEach(async () => {
  vi.clearAllMocks();
  for (const fake of Object.values(k8s)) {
    if (vi.isMockFunction(fake)) fake.mockReset();
  }
  vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "edp");
  vi.stubEnv("DEFAULT_CLUSTER_NAME", "main");
  cluster = new FakeCluster();
  cluster.install();
  history = new FakeRunHistory();
  runHistoryPort.clientOf = (namespace) => history.client(namespace);

  logLines = [];
  app = Fastify({
    logger: {
      level: "warn",
      stream: { write: (line: string) => logLines.push(line) },
    },
    genReqId: genRequestId,
  });
  registerServerErrors(app);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  app.decorateRequest("session", null as any);
  app.addHook("onRequest", async (req) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (req as any).session = { user: structuredClone(mockSession.user) };
  });
  registerOpenApi(app, createRegisterOpenApiOptions());
  await app.ready();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await app.close();
});

function read(name: string, query = "") {
  return app.inject({
    method: "GET",
    url: `/rest/v1/pipelineruns/${name}${query}`,
  });
}

const REVIEW_RUN_IN_PROGRESS: RunFixture = {
  name: "review-my-app-x7k2p",
  namespace: "team-a",
  creationTimestamp: "2026-12-10T10:00:00Z",
  labels: {
    "app.edp.epam.com/codebase": "my-app",
    "app.edp.epam.com/pipelinetype": "review",
  },
  git: {
    "app.edp.epam.com/git-commit-sha": SHA,
    "app.edp.epam.com/git-branch": "feature/login",
    "app.edp.epam.com/git-target-branch": "main",
    "app.edp.epam.com/git-change-number": "42",
    "app.edp.epam.com/git-change-url":
      "https://git.example.com/team/my-app/-/merge_requests/42",
    "app.edp.epam.com/git-author": "jdoe",
  },
  pipeline: "gitlab-npm-react-app-review",
  condition: {
    type: "Succeeded",
    status: "Unknown",
    reason: "Running",
    message:
      "Tasks Completed: 1 (Failed: 0, Cancelled 0), Incomplete: 1, Skipped: 0",
  },
  startTime: "2026-12-10T10:00:05Z",
  taskRuns: [
    {
      name: "review-my-app-x7k2p-fetch-repository",
      pipelineTask: "fetch-repository",
      condition: { type: "Succeeded", status: "True", reason: "Succeeded" },
      startTime: "2026-12-10T10:00:05Z",
      completionTime: "2026-12-10T10:00:20Z",
      steps: [
        {
          name: "clone",
          terminated: {
            exitCode: 0,
            reason: "Completed",
            startedAt: "2026-12-10T10:00:08Z",
            finishedAt: "2026-12-10T10:00:19Z",
          },
        },
      ],
    },
    {
      name: "review-my-app-x7k2p-build",
      pipelineTask: "build",
      condition: { type: "Succeeded", status: "Unknown", reason: "Running" },
      startTime: "2026-12-10T10:00:21Z",
      steps: [
        { name: "compile", running: { startedAt: "2026-12-10T10:00:25Z" } },
        { name: "test", waiting: { reason: "PodInitializing" } },
      ],
    },
  ],
};

/** The Portal writes the branch name under the three Git keys and an empty change number. */
const PORTAL_BUILD: RunFixture = {
  name: "build-my-app-main-q8w4e",
  creationTimestamp: "2026-12-10T09:00:00Z",
  labels: {
    "app.edp.epam.com/codebase": "my-app",
    "app.edp.epam.com/codebasebranch": "my-app-main",
    "app.edp.epam.com/pipelinetype": "build",
  },
  git: {
    "app.edp.epam.com/git-commit-sha": "main",
    "app.edp.epam.com/git-branch": "main",
    "app.edp.epam.com/git-target-branch": "main",
    "app.edp.epam.com/git-change-number": "",
    "app.edp.epam.com/git-repository": "team/my-app",
    "app.edp.epam.com/git-author": "",
    "app.edp.epam.com/git-avatar": "",
    "app.edp.epam.com/git-change-url": "",
  },
  pipeline: "github-npm-react-app-build-default",
  condition: {
    type: "Succeeded",
    status: "True",
    reason: "Succeeded",
    message: "Tasks Completed: 1 (Failed: 0, Cancelled 0), Skipped: 0",
  },
  startTime: "2026-12-10T09:00:01Z",
  completionTime: "2026-12-10T09:03:00Z",
  results: [
    { name: "VCS_TAG", value: "my-app-0.1.0-SNAPSHOT.7" },
    { name: "IMAGE_TAGS", value: ["0.1.0-SNAPSHOT.7", "latest"] },
  ],
  taskRuns: [
    {
      name: "build-my-app-main-q8w4e-build",
      pipelineTask: "build",
      condition: { type: "Succeeded", status: "True", reason: "Succeeded" },
      startTime: "2026-12-10T09:00:01Z",
      completionTime: "2026-12-10T09:03:00Z",
      steps: [
        {
          name: "compile",
          terminated: {
            exitCode: 0,
            reason: "Completed",
            startedAt: "2026-12-10T09:00:05Z",
            finishedAt: "2026-12-10T09:02:59Z",
          },
        },
      ],
      log: "[compile] done\n",
    },
  ],
};

const ESC = "\u001b";

/** Step `unit` of Task `test` fails; Step `report` did not run after it and also shows exit code 1. */
const FAILED_REVIEW: RunFixture = {
  name: "review-my-app-f4il1",
  creationTimestamp: "2026-12-10T11:00:00Z",
  labels: {
    "app.edp.epam.com/codebase": "my-app",
    "app.edp.epam.com/pipelinetype": "review",
  },
  git: {
    "app.edp.epam.com/git-commit-sha": SHA,
    "app.edp.epam.com/git-branch": "feature/login",
    "app.edp.epam.com/git-target-branch": "main",
    "app.edp.epam.com/git-change-number": "42",
  },
  condition: {
    type: "Succeeded",
    status: "False",
    reason: "Failed",
    message: "Tasks Completed: 2 (Failed: 1, Cancelled 0), Skipped: 1",
  },
  startTime: "2026-12-10T11:00:01Z",
  completionTime: "2026-12-10T11:05:00Z",
  taskRuns: [
    {
      name: "review-my-app-f4il1-test",
      pipelineTask: "test",
      condition: { type: "Succeeded", status: "False", reason: "Failed" },
      startTime: "2026-12-10T11:01:00Z",
      completionTime: "2026-12-10T11:04:00Z",
      steps: [
        { name: "install", terminated: { exitCode: 0, reason: "Completed" } },
        { name: "unit", terminated: { exitCode: 1, reason: "Error" } },
        { name: "report", terminated: { exitCode: 1, reason: "Error" } },
      ],
      log: [
        "[prepare] 2026/12/10 11:01:00 Entrypoint initialization",
        "[install] added 812 packages",
        ...Array.from({ length: 38 }, (_, i) => `[unit] unit line ${i + 1}`),
        `[unit] ${ESC}[31mFAIL${ESC}[0m src/app.test.ts\r`,
        "[unit] npm ERR! Test failed.",
        "[report] skipped",
        "",
      ].join("\n"),
    },
    {
      name: "review-my-app-f4il1-cleanup",
      pipelineTask: "cleanup",
      condition: { type: "Succeeded", status: "False", reason: "Failed" },
      startTime: "2026-12-10T11:04:10Z",
      completionTime: "2026-12-10T11:05:00Z",
      steps: [{ name: "remove", terminated: { exitCode: 2, reason: "Error" } }],
    },
  ],
};

describe("GET /rest/v1/pipelineruns/:name", () => {
  it("returns a live run in progress with its Tasks and Steps", async () => {
    cluster.add(REVIEW_RUN_IN_PROGRESS);

    const res = await read("review-my-app-x7k2p", "?namespace=team-a");

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      name: "review-my-app-x7k2p",
      namespace: "team-a",
      project: "my-app",
      branch: "main",
      changeNumber: "42",
      changeUrl: "https://git.example.com/team/my-app/-/merge_requests/42",
      author: "jdoe",
      type: "review",
      pipeline: "gitlab-npm-react-app-review",
      status: "Running",
      message:
        "Tasks Completed: 1 (Failed: 0, Cancelled 0), Incomplete: 1, Skipped: 0",
      startTime: "2026-12-10T10:00:05Z",
      completionTime: null,
      commitSha: SHA,
      origin: "live",
      portalUrl:
        "http://localhost:8000/c/main/cicd/pipelineruns/team-a/review-my-app-x7k2p",
      results: [],
      tasks: [
        {
          name: "fetch-repository",
          status: "Succeeded",
          startTime: "2026-12-10T10:00:05Z",
          completionTime: "2026-12-10T10:00:20Z",
          retries: 0,
          steps: [
            {
              name: "clone",
              status: "Succeeded",
              exitCode: 0,
              startTime: "2026-12-10T10:00:08Z",
              completionTime: "2026-12-10T10:00:19Z",
            },
          ],
        },
        {
          name: "build",
          status: "Running",
          startTime: "2026-12-10T10:00:21Z",
          completionTime: null,
          retries: 0,
          steps: [
            {
              name: "compile",
              status: "Running",
              exitCode: null,
              startTime: "2026-12-10T10:00:25Z",
              completionTime: null,
            },
            {
              name: "test",
              status: "Pending",
              exitCode: null,
              startTime: null,
              completionTime: null,
            },
          ],
        },
      ],
      failureCause: null,
    });
  });

  it("reads the run of the default namespace when the request has no namespace", async () => {
    cluster.add({ ...REVIEW_RUN_IN_PROGRESS, namespace: "edp" });
    cluster.add({ ...REVIEW_RUN_IN_PROGRESS, namespace: "team-a" });

    const byDefault = await read("review-my-app-x7k2p");
    const byNamespace = await read("review-my-app-x7k2p", "?namespace=team-a");

    expect(byDefault.json()).toMatchObject({ namespace: "edp" });
    expect(byNamespace.json()).toMatchObject({ namespace: "team-a" });
  });

  it("returns the same fields for a run when it is live and after it is archived; only origin differs", async () => {
    const run = PORTAL_BUILD;
    cluster.add(run);
    const live = (await read("build-my-app-main-q8w4e")).json<Json>();

    cluster = new FakeCluster();
    cluster.install();
    history.archive(run);
    const archived = (await read("build-my-app-main-q8w4e")).json<Json>();

    expect(live.origin).toBe("live");
    expect(archived).toEqual({ ...live, origin: "archived" });
  });

  it("gives an ended Build run that the Portal started the Git tag, no commit SHA and no change number", async () => {
    history.archive(PORTAL_BUILD);

    const res = await read("build-my-app-main-q8w4e");

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      status: "Succeeded",
      type: "build",
      branch: "main",
      commitSha: null,
      changeNumber: null,
      changeUrl: null,
      author: null,
      completionTime: "2026-12-10T09:03:00Z",
      results: [
        { name: "VCS_TAG", value: "my-app-0.1.0-SNAPSHOT.7" },
        { name: "IMAGE_TAGS", value: '["0.1.0-SNAPSHOT.7","latest"]' },
      ],
    });
  });

  it("returns the live run when the run history has a run of the same name", async () => {
    history.archive({
      ...PORTAL_BUILD,
      creationTimestamp: "2026-12-09T08:00:00Z",
    });
    cluster.add({ ...PORTAL_BUILD, creationTimestamp: "2026-12-10T09:00:00Z" });

    const res = await read("build-my-app-main-q8w4e");

    expect(res.json()).toMatchObject({ origin: "live" });
  });

  it("returns the archived run with the newest creation time when two archived runs have one name", async () => {
    history.archive({
      ...PORTAL_BUILD,
      creationTimestamp: "2026-12-08T08:00:00Z",
      startTime: "2026-12-08T08:00:01Z",
    });
    history.archive({
      ...PORTAL_BUILD,
      creationTimestamp: "2026-12-10T09:00:00Z",
      startTime: "2026-12-10T09:00:01Z",
    });
    history.archive({
      ...PORTAL_BUILD,
      creationTimestamp: "2026-12-09T08:00:00Z",
      startTime: "2026-12-09T08:00:01Z",
    });

    const res = await read("build-my-app-main-q8w4e");

    expect(res.json()).toMatchObject({
      origin: "archived",
      startTime: "2026-12-10T09:00:01Z",
    });
  });

  describe("failure cause", () => {
    it("names the failed Task, the first Step with a non-zero exit code and the last 25 lines of its log", async () => {
      history.archive(FAILED_REVIEW);

      const res = await read("review-my-app-f4il1");

      expect(res.statusCode).toBe(200);
      const body = res.json<{
        status: string;
        failureCause: { task: string; step: string; excerpt: string };
      }>();
      expect(body.status).toBe("Failed");
      expect(body.failureCause.task).toBe("test");
      expect(body.failureCause.step).toBe("unit");
      const lines = body.failureCause.excerpt.split("\n");
      expect(lines).toHaveLength(25);
      expect(lines[0]).toBe("unit line 16");
      expect(lines.at(-2)).toBe("FAIL src/app.test.ts");
      expect(lines.at(-1)).toBe("npm ERR! Test failed.");
    });

    it("names the failed Task and Step with no excerpt while the run history does not have the run", async () => {
      cluster.add(FAILED_REVIEW);

      const res = await read("review-my-app-f4il1");

      expect(res.json()).toMatchObject({
        status: "Failed",
        origin: "live",
        failureCause: { task: "test", step: "unit", excerpt: null },
      });
    });

    it("gives the excerpt for an ended live run that the run history already has", async () => {
      const stored = { resultUid: randomUUID(), recordUid: randomUUID() };
      cluster.add({ ...FAILED_REVIEW, stored });
      history.archive({ ...FAILED_REVIEW, stored }, stored.resultUid);

      const res = await read("review-my-app-f4il1");

      expect(
        res.json<{ failureCause: { excerpt: string } }>().failureCause.excerpt
      ).toContain("npm ERR! Test failed.");
    });

    it("uses the live copy of an ended run when its record annotation does not name a record by UUID", async () => {
      const stored = { resultUid: "..%2Fother", recordUid: "x?y" };
      cluster.add({ ...FAILED_REVIEW, stored });
      history.archive({ ...FAILED_REVIEW, stored });

      const res = await read("review-my-app-f4il1");

      expect(res.json()).toMatchObject({
        origin: "live",
        failureCause: { excerpt: null },
      });
    });

    it("uses the live copy of an ended run when the run history does not answer", async () => {
      const stored = { resultUid: randomUUID(), recordUid: randomUUID() };
      cluster.add({ ...FAILED_REVIEW, stored });
      history.state = "unreachable";

      const res = await read("review-my-app-f4il1");

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ origin: "live" });
    });

    it("names the Task that Tekton cancelled at the timeout of the run", async () => {
      history.archive({
        ...FAILED_REVIEW,
        condition: {
          type: "Succeeded",
          status: "False",
          reason: "PipelineRunTimeout",
        },
        taskRuns: [
          {
            name: "review-my-app-f4il1-test",
            pipelineTask: "test",
            condition: {
              type: "Succeeded",
              status: "False",
              reason: "TaskRunCancelled",
            },
            completionTime: "2026-12-10T11:04:00Z",
            steps: [
              { name: "install", terminated: { exitCode: 0 } },
              {
                name: "unit",
                terminated: { exitCode: 1, reason: "TaskRunCancelled" },
              },
            ],
            log: "[install] ok\n[unit] still running\n",
          },
        ],
      });

      const res = await read("review-my-app-f4il1");

      expect(res.json()).toMatchObject({
        status: "Timeout",
        failureCause: {
          task: "test",
          step: "unit",
          excerpt: "still running",
        },
      });
    });

    it("gives a Step that did not run after a failure the status Cancelled", async () => {
      history.archive({
        ...FAILED_REVIEW,
        taskRuns: [
          {
            ...FAILED_REVIEW.taskRuns![0],
            steps: [
              { name: "unit", terminated: { exitCode: 1, reason: "Error" } },
              {
                name: "report",
                terminationReason: "Skipped",
                terminated: { exitCode: 1, reason: "Error" },
              },
            ],
          },
        ],
      });

      const res = await read("review-my-app-f4il1");

      expect(
        res.json<{ tasks: { steps: { name: string; status: string }[] }[] }>()
          .tasks[0].steps
      ).toEqual([
        expect.objectContaining({ name: "unit", status: "Failed" }),
        expect.objectContaining({ name: "report", status: "Cancelled" }),
      ]);
    });

    it("keeps the last state of a progress line and cuts a very long line", async () => {
      history.archive({
        ...FAILED_REVIEW,
        taskRuns: [
          {
            ...FAILED_REVIEW.taskRuns![0],
            log: [
              "[unit] 10%\r20%\r100%\r",
              `[unit] ${"x".repeat(2_000)}`,
              "",
            ].join("\n"),
          },
        ],
      });

      const res = await read("review-my-app-f4il1");

      expect(
        res.json<{ failureCause: { excerpt: string } }>().failureCause.excerpt
      ).toBe(`100%\n${"x".repeat(500)}…`);
    });

    it("gives the last lines of a log larger than the read limit", async () => {
      const unitLines = Array.from(
        { length: 20_000 },
        (_, i) => `[unit] line ${i + 1} ${"-".repeat(20)}`
      );
      history.archive({
        ...FAILED_REVIEW,
        taskRuns: [
          {
            ...FAILED_REVIEW.taskRuns![0],
            log: `${unitLines.join("\n")}\n`,
          },
        ],
      });

      const res = await read("review-my-app-f4il1");

      const lines = res
        .json<{ failureCause: { excerpt: string } }>()
        .failureCause.excerpt.split("\n");
      expect(lines).toHaveLength(25);
      expect(lines.at(-1)).toBe(`line 20000 ${"-".repeat(20)}`);
    });

    it("keeps 25 cut lines of a failed Step whose lines are very long", async () => {
      const long = (i: number) =>
        `[unit] ${String(i).padStart(2, "0")}${"x".repeat(32 * 1024)}`;
      history.archive({
        ...FAILED_REVIEW,
        taskRuns: [
          {
            ...FAILED_REVIEW.taskRuns![0],
            log: `${Array.from({ length: 30 }, (_, i) => long(i + 1)).join("\n")}\n`,
          },
        ],
      });

      const res = await read("review-my-app-f4il1");

      const lines = res
        .json<{ failureCause: { excerpt: string } }>()
        .failureCause.excerpt.split("\n");
      expect(lines).toHaveLength(25);
      expect(lines[0]).toBe(`06${"x".repeat(498)}…`);
      expect(lines.at(-1)).toBe(`30${"x".repeat(498)}…`);
    });

    it("ends each line at a line feed after a carriage return", async () => {
      history.archive({
        ...FAILED_REVIEW,
        taskRuns: [
          {
            ...FAILED_REVIEW.taskRuns![0],
            log: "[unit] first\r\n[unit] second\r\n",
          },
        ],
      });

      const res = await read("review-my-app-f4il1");

      expect(
        res.json<{ failureCause: { excerpt: string } }>().failureCause.excerpt
      ).toBe("first\nsecond");
    });

    it("ends a progress line at a line feed after more than one carriage return", async () => {
      history.archive({
        ...FAILED_REVIEW,
        taskRuns: [
          {
            ...FAILED_REVIEW.taskRuns![0],
            log: "[unit] 10%\r100%\r\r\n[unit] done\n",
          },
        ],
      });

      const res = await read("review-my-app-f4il1");

      expect(
        res.json<{ failureCause: { excerpt: string } }>().failureCause.excerpt
      ).toBe("100%\ndone");
    });

    it("keeps the text of a line that has more escape sequences than the line width", async () => {
      history.archive({
        ...FAILED_REVIEW,
        taskRuns: [
          {
            ...FAILED_REVIEW.taskRuns![0],
            log: `[unit] ${"\x1b[31m\x1b[0m".repeat(300)}boom\n`,
          },
        ],
      });

      const res = await read("review-my-app-f4il1");

      expect(
        res.json<{ failureCause: { excerpt: string } }>().failureCause.excerpt
      ).toBe("boom");
    });

    it("removes an escape sequence that is longer than the line width and spans log chunks", async () => {
      history.archive({
        ...FAILED_REVIEW,
        taskRuns: [
          {
            ...FAILED_REVIEW.taskRuns![0],
            log: `[unit] \x1b]8;;https://example.com/${"x".repeat(5000)}\x07boom\x1b]8;;\x1b\\\n`,
          },
        ],
      });

      const res = await read("review-my-app-f4il1");

      expect(
        res.json<{ failureCause: { excerpt: string } }>().failureCause.excerpt
      ).toBe("boom");
    });

    it("keeps the run and the failed Step of an ended live run when only its stored log cannot be read", async () => {
      const stored = { resultUid: randomUUID(), recordUid: randomUUID() };
      cluster.add({ ...FAILED_REVIEW, stored });
      history.archive({ ...FAILED_REVIEW, stored }, stored.resultUid);
      history.logsUnreachable = true;

      const res = await read("review-my-app-f4il1");

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        status: "Failed",
        failureCause: { task: "test", step: "unit", excerpt: null },
      });
    });

    it("gives text of an archived run with characters outside ASCII unchanged", async () => {
      history.archive({
        ...FAILED_REVIEW,
        git: {
          ...FAILED_REVIEW.git,
          "app.edp.epam.com/git-author": "José Müller",
        },
        condition: { ...FAILED_REVIEW.condition, message: "Échec: 1 tâche" },
      });

      const res = await read("review-my-app-f4il1");

      expect(res.json()).toMatchObject({
        author: "José Müller",
        message: "Échec: 1 tâche",
      });
    });

    it("leaves out a TaskRun of an older run with the same name", async () => {
      cluster.add({
        ...REVIEW_RUN_IN_PROGRESS,
        taskRuns: [
          ...REVIEW_RUN_IN_PROGRESS.taskRuns!,
          {
            name: "review-my-app-x7k2p-old-test",
            pipelineTask: "old-test",
            ownerUid: "uid-of-a-deleted-run",
            condition: { type: "Succeeded", status: "False", reason: "Failed" },
          },
        ],
      });

      const res = await read("review-my-app-x7k2p", "?namespace=team-a");

      expect(
        res.json<{ tasks: { name: string }[] }>().tasks.map((t) => t.name)
      ).toEqual(["fetch-repository", "build"]);
    });

    it("leaves out a TaskRun with the name label of the run and no owner", async () => {
      cluster.add({
        ...REVIEW_RUN_IN_PROGRESS,
        taskRuns: [
          ...REVIEW_RUN_IN_PROGRESS.taskRuns!,
          {
            name: "review-my-app-x7k2p-orphan",
            pipelineTask: "orphan",
            ownerless: true,
            condition: { type: "Succeeded", status: "False", reason: "Failed" },
          },
        ],
      });

      const res = await read("review-my-app-x7k2p", "?namespace=team-a");

      expect(
        res.json<{ tasks: { name: string }[] }>().tasks.map((t) => t.name)
      ).toEqual(["fetch-repository", "build"]);
    });

    it("reads a run whose name has dots", async () => {
      cluster.add({ ...REVIEW_RUN_IN_PROGRESS, name: "release-1.2.3" });

      const res = await read("release-1.2.3", "?namespace=team-a");

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ name: "release-1.2.3" });
    });

    it("has a Task with a retry count of 1 or more for a retried Task", async () => {
      history.archive({
        ...FAILED_REVIEW,
        taskRuns: FAILED_REVIEW.taskRuns!.map((taskRun) => ({
          ...taskRun,
          retries: 2,
        })),
      });

      const res = await read("review-my-app-f4il1");

      expect(
        res.json<{ tasks: { name: string; retries: number }[] }>().tasks
      ).toContainEqual(expect.objectContaining({ name: "test", retries: 2 }));
    });
  });

  it.each([
    ["no condition", undefined, "Pending"],
    [
      "a pending run",
      { status: "Unknown", reason: "PipelineRunPending" },
      "Pending",
    ],
    ["a running run", { status: "Unknown", reason: "Running" }, "Running"],
    [
      "a run that stops",
      { status: "Unknown", reason: "CancelledRunningFinally" },
      "Cancelling",
    ],
    ["a run that passed", { status: "True", reason: "Succeeded" }, "Succeeded"],
    ["a run that failed", { status: "False", reason: "Failed" }, "Failed"],
    [
      "a run past its time limit",
      { status: "False", reason: "PipelineRunTimeout" },
      "Timeout",
    ],
    ["a cancelled run", { status: "False", reason: "Cancelled" }, "Cancelled"],
  ])("gives %s the status %s", async (_, condition, status) => {
    cluster.add({
      ...REVIEW_RUN_IN_PROGRESS,
      condition: condition && { type: "Succeeded", ...condition },
    });

    const res = await read("review-my-app-x7k2p", "?namespace=team-a");

    expect(res.json()).toMatchObject({ status });
  });

  it("gives message null for a run with no condition message", async () => {
    cluster.add({ ...REVIEW_RUN_IN_PROGRESS, condition: undefined });

    const res = await read("review-my-app-x7k2p", "?namespace=team-a");

    expect(res.json()).toMatchObject({ message: null });
  });

  it("gives an archived run with no end status the status Unknown", async () => {
    history.archive({
      ...PORTAL_BUILD,
      condition: { type: "Succeeded", status: "Unknown", reason: "Running" },
    });

    const res = await read("build-my-app-main-q8w4e");

    expect(res.json()).toMatchObject({ status: "Unknown" });
  });

  it("has no field named resultUid, recordUid or filter at any depth", async () => {
    history.archive(FAILED_REVIEW);

    const res = await read("review-my-app-f4il1");

    expect(keysOf(res.json())).not.toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^(resultUid|recordUid|filter)$/),
      ])
    );
  });

  describe("errors", () => {
    it("returns an archived run to an authenticated Caller with no Kubernetes permission in its namespace", async () => {
      history.archive(FAILED_REVIEW);
      cluster.callerHasRbac = false;

      const res = await read("review-my-app-f4il1");

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ origin: "archived", portalUrl: null });
    });

    it("reads an archived run in a namespace named results", async () => {
      history.archive({ ...FAILED_REVIEW, namespace: "results" });

      const res = await read("review-my-app-f4il1", "?namespace=results");

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        namespace: "results",
        failureCause: { task: "test", step: "unit" },
      });
    });

    it("gives 403 permission_denied with the verb get to a Caller with no Kubernetes permission for a live run", async () => {
      cluster.add(REVIEW_RUN_IN_PROGRESS);
      cluster.callerHasRbac = false;

      const res = await read("review-my-app-x7k2p", "?namespace=team-a");

      expect(res.statusCode).toBe(403);
      expect(res.json<ErrorBody>().error).toMatchObject({
        reason: "permission_denied",
        message: expect.stringContaining(
          "no permission to get PipelineRuns in the namespace team-a"
        ),
      });
    });

    it("gives 403 permission_denied that names TaskRuns when the Caller cannot list the TaskRuns of a live run", async () => {
      cluster.add(REVIEW_RUN_IN_PROGRESS);
      cluster.taskRunListStatus = 403;

      const res = await read("review-my-app-x7k2p", "?namespace=team-a");

      expect(res.statusCode).toBe(403);
      expect(res.json<ErrorBody>().error).toEqual({
        code: "FORBIDDEN",
        reason: "permission_denied",
        message:
          "The Caller has no permission to list TaskRuns in the namespace team-a. " +
          "A platform administrator gives this permission. A call with the same token fails.",
      });
    });

    it("gives 503 archive_unreachable when the run history answers 404 to a list", async () => {
      history.state = "wrongUrl";

      const res = await read("review-my-app-f4il1");

      expect(res.statusCode).toBe(503);
      expect(res.json<ErrorBody>().error).toMatchObject({
        reason: "archive_unreachable",
      });
    });

    it("gives 403 permission_denied with the verb get when the Caller cannot get the live run", async () => {
      cluster.getStatus = 403;

      const res = await read("review-my-app-f4il1");

      expect(res.statusCode).toBe(403);
      expect(res.json<ErrorBody>().error.message).toContain(
        "no permission to get PipelineRuns in the namespace edp"
      );
    });

    it("gives 404 pipelinerun_not_found for a run that neither store has", async () => {
      const res = await read("ghost-run");

      expect(res.statusCode).toBe(404);
      expect(res.json<ErrorBody>().error).toEqual({
        code: "NOT_FOUND",
        reason: "pipelinerun_not_found",
        message:
          "The namespace edp has no PipelineRun ghost-run. The list call gives the PipelineRun names.",
      });
    });

    it("gives 404 archive_not_configured for a run that is not live when the run history is not configured", async () => {
      history.state = "notConfigured";

      const res = await read("review-my-app-f4il1");

      expect(res.statusCode).toBe(404);
      expect(res.json<ErrorBody>().error).toMatchObject({
        reason: "archive_not_configured",
      });
    });

    it("gives 503 archive_unreachable for a run that is not live when the run history does not answer", async () => {
      history.state = "unreachable";

      const res = await read("review-my-app-f4il1");

      expect(res.statusCode).toBe(503);
      expect(res.json<ErrorBody>().error).toEqual({
        code: "SERVICE_UNAVAILABLE",
        reason: "archive_unreachable",
        message: "The run history does not answer. A later call can succeed.",
      });
    });

    it("gives 503 archive_unreachable when the log of an archived failed run cannot be read", async () => {
      history.archive(FAILED_REVIEW);
      history.logsUnreachable = true;

      const res = await read("review-my-app-f4il1");

      expect(res.statusCode).toBe(503);
      expect(res.json<ErrorBody>().error).toMatchObject({
        reason: "archive_unreachable",
      });
    });

    it("returns a live run in progress when the run history does not answer", async () => {
      history.state = "unreachable";
      cluster.add(REVIEW_RUN_IN_PROGRESS);

      const res = await read("review-my-app-x7k2p", "?namespace=team-a");

      expect(res.statusCode).toBe(200);
    });

    it("gives 401 unauthenticated for a Kubernetes 401", async () => {
      cluster.getStatus = 401;

      const res = await read("review-my-app-f4il1");

      expect(res.statusCode).toBe(401);
      expect(res.json<ErrorBody>().error).toMatchObject({
        code: "UNAUTHORIZED",
        reason: "unauthenticated",
      });
    });

    it("gives 401 unauthenticated for a Kubernetes 401 also when the run history has the run", async () => {
      history.archive(FAILED_REVIEW);
      cluster.getStatus = 401;

      const res = await read("review-my-app-f4il1");

      expect(res.statusCode).toBe(401);
      expect(res.json<ErrorBody>().error).toMatchObject({
        reason: "unauthenticated",
      });
    });

    it.each<[string, () => void, number, string]>([
      ["permission_denied", () => (cluster.getStatus = 403), 403, "FORBIDDEN"],
      ["unauthenticated", () => (cluster.getStatus = 401), 401, "UNAUTHORIZED"],
      [
        "a Kubernetes error with no tag",
        () => (cluster.getStatus = 422),
        422,
        "UNPROCESSABLE_CONTENT",
      ],
      [
        "a Kubernetes server error",
        () => (cluster.getStatus = 500),
        500,
        "INTERNAL_SERVER_ERROR",
      ],
      ["pipelinerun_not_found", () => {}, 404, "NOT_FOUND"],
      [
        "archive_not_configured",
        () => (history.state = "notConfigured"),
        404,
        "NOT_FOUND",
      ],
      [
        "archive_unreachable",
        () => (history.state = "unreachable"),
        503,
        "SERVICE_UNAVAILABLE",
      ],
      [
        "archive_unreachable for an HTTP status",
        () => (history.state = "wrongUrl"),
        503,
        "SERVICE_UNAVAILABLE",
      ],
      [
        "a run history fault with no HTTP status",
        () => (history.state = "faulty"),
        500,
        "INTERNAL_SERVER_ERROR",
      ],
    ])(
      "gives %s with no internal text and with a request id",
      async (_, arrange, status, code) => {
        arrange();

        const res = await read("review-my-app-f4il1");

        expect(res.statusCode).toBe(status);
        expect(res.json<ErrorBody>().error.code).toBe(code);
        expect(["code", "message", "reason"]).toEqual(
          expect.arrayContaining(Object.keys(res.json<ErrorBody>().error))
        );
        for (const text of [
          "system:serviceaccount",
          "tekton-results-api-service",
          "TEKTON_RESULTS_URL",
          "node_modules",
          "ECONNREFUSED",
        ]) {
          expect(res.body).not.toContain(text);
        }
        expect(res.headers["x-request-id"]).toMatch(
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
        );
      }
    );

    it("logs the cause of archive_unreachable under the request id of the answer", async () => {
      history.state = "unreachable";

      const res = await read("review-my-app-f4il1");

      const requestId = res.headers["x-request-id"];
      expect(
        logLines.some(
          (line) =>
            line.includes(`"reqId":"${requestId}"`) &&
            line.includes("ECONNREFUSED")
        )
      ).toBe(true);
    });

    it("gives 400 invalid_input for a name that is not a Kubernetes name", async () => {
      const res = await read("Not_A_Name");

      expect(res.statusCode).toBe(400);
      expect(res.json<ErrorBody>().error).toMatchObject({
        reason: "invalid_input",
      });
    });
  });
});

describe("POST /rest/v1/pipelineruns/stop", () => {
  function stop(...names: string[]) {
    return app.inject({
      method: "POST",
      url: "/rest/v1/pipelineruns/stop",
      payload: { runs: names.map((name) => ({ namespace: "edp", name })) },
    });
  }

  it("gives skipped with already_done for a run that only the run history has", async () => {
    history.archive(FAILED_REVIEW);

    const res = await stop("review-my-app-f4il1", "ghost-run");

    expect(res.statusCode).toBe(200);
    expect(res.json<{ results: Json[] }>().results).toEqual([
      {
        namespace: "edp",
        name: "review-my-app-f4il1",
        result: "skipped",
        reason: "already_done",
      },
      {
        namespace: "edp",
        name: "ghost-run",
        result: "skipped",
        reason: "not_found",
      },
    ]);
  });

  it("gives skipped with not_found when the run history does not answer", async () => {
    history.archive(FAILED_REVIEW);
    history.state = "unreachable";

    const res = await stop("review-my-app-f4il1");

    expect(res.json<{ results: Json[] }>().results).toEqual([
      expect.objectContaining({ result: "skipped", reason: "not_found" }),
    ]);
  });
});

function keysOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysOf);
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, child]) => [
    key,
    ...keysOf(child),
  ]);
}
