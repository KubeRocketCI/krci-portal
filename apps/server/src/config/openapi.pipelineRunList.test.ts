import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import {
  createResultAnnotations,
  type TektonResultStatus,
} from "@my-project/shared";
import { HttpNetworkError, notConfiguredError } from "@my-project/trpc";
import { k8sApiError } from "@my-project/trpc/__mocks__/k8sApiError.js";
import { matchesSelector } from "./__fixtures__/labelSelector.js";
import {
  INTERNAL,
  pageOf,
  refuseUnsafeFilter,
  RESULT_ANNOTATIONS,
  type Json,
} from "./__fixtures__/pipelineRunStores.js";
import {
  createRestTestApp,
  type RestErrorBody,
} from "./__fixtures__/restTestApp.js";

const k8s = vi.hoisted(() => ({
  KubeConfig: {},
  getResource: vi.fn(),
  listResource: vi.fn(),
  listAllResources: vi.fn(),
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

const SHA_OLD = "1111111111111111111111111111111111111111";
const SHA_NEW = "2222222222222222222222222222222222222222";

interface RunFixture {
  name: string;
  namespace?: string;
  creationTimestamp: string;
  project?: string;
  type?: string;
  /** Name of the CodebaseBranch resource. */
  branchResource?: string;
  deployment?: string;
  environment?: string;
  rerunOf?: string;
  git?: Record<string, string>;
  pipeline?: string;
  /** Live: the `Succeeded` condition; no condition is a run that has not started. */
  condition?: { status: string; reason?: string; message?: string };
  startTime?: string;
  completionTime?: string;
}

interface ArchiveFixture extends RunFixture {
  /**
   * `UNKNOWN` is the zero value: the Result summary has no `status` key.
   * A number is a value outside the enum: the API gives it as a number.
   */
  status: TektonResultStatus | number;
  /** Result `create_time`: the run history creates the Result when the first Task ends. */
  createTime?: string;
  /** The watcher only puts the lineage label in Result annotations if configured to summarize it. */
  summarizeRerunOf?: boolean;
}

function labelsOf(run: RunFixture): Record<string, string> {
  return Object.fromEntries(
    [
      ["app.edp.epam.com/codebase", run.project],
      ["app.edp.epam.com/pipelinetype", run.type],
      ["app.edp.epam.com/codebasebranch", run.branchResource],
      ["app.edp.epam.com/cdpipeline", run.deployment],
      ["app.edp.epam.com/cdstage", run.environment],
      ["tekton.dev/pipeline", run.pipeline ?? "github-review"],
    ].filter((entry): entry is [string, string] => entry[1] !== undefined)
  );
}

function pipelineRunObject(run: RunFixture): Json {
  return {
    apiVersion: "tekton.dev/v1",
    kind: "PipelineRun",
    metadata: {
      name: run.name,
      namespace: run.namespace ?? "edp",
      uid: `uid-${run.name}`,
      creationTimestamp: run.creationTimestamp,
      labels: {
        ...labelsOf(run),
        ...(run.rerunOf !== undefined && {
          "dashboard.tekton.dev/rerunOf": run.rerunOf,
        }),
      },
      annotations: run.git
        ? { [RESULT_ANNOTATIONS]: JSON.stringify(run.git) }
        : {},
    },
    spec: { pipelineRef: { name: run.pipeline ?? "github-review" } },
    status: {
      ...(run.condition
        ? { conditions: [{ type: "Succeeded", ...run.condition }] }
        : {}),
      ...(run.startTime ? { startTime: run.startTime } : {}),
      ...(run.completionTime ? { completionTime: run.completionTime } : {}),
    },
  };
}

interface BranchFixture {
  name: string;
  project: string;
  branchName: string;
  /** A label that the operator has not corrected yet. */
  labelProject?: string;
}

class FakeCluster {
  private runs: RunFixture[] = [];
  readonly projects = new Set<string>(["my-app"]);
  readonly branches: BranchFixture[] = [
    { name: "my-app-main", project: "my-app", branchName: "main" },
  ];
  /** `false`: Kubernetes answers 403 to each read, as for a Caller with no RoleBinding. */
  callerHasRbac = true;
  readonly selectors: string[] = [];

  add(...runs: RunFixture[]): void {
    this.runs.push(...runs);
  }

  remove(name: string): void {
    this.runs = this.runs.filter((run) => run.name !== name);
  }

  install(): void {
    k8s.getResource.mockImplementation(
      async (config: { kind: string }, name: string, namespace: string) => {
        if (!this.callerHasRbac) throw k8sApiError(403, INTERNAL.k8sBody);
        if (config.kind === "Codebase" && this.projects.has(name)) {
          return {
            apiVersion: "v2.edp.epam.com/v1",
            kind: "Codebase",
            metadata: { name, namespace },
            spec: {},
          };
        }
        throw k8sApiError(404, INTERNAL.k8sBody);
      }
    );
    k8s.listResource.mockImplementation(
      async (config: { kind: string }, namespace: string, selector: string) => {
        if (!this.callerHasRbac) throw k8sApiError(403, INTERNAL.k8sBody);
        if (config.kind !== "CodebaseBranch") {
          throw k8sApiError(404, INTERNAL.k8sBody);
        }
        const items = this.branches
          .map((branch) => ({
            apiVersion: "v2.edp.epam.com/v1",
            kind: "CodebaseBranch",
            metadata: {
              name: branch.name,
              namespace,
              labels: {
                "app.edp.epam.com/codebase":
                  branch.labelProject ?? branch.project,
              },
            },
            spec: {
              codebaseName: branch.project,
              branchName: branch.branchName,
            },
          }))
          .filter((item) => matchesSelector(item.metadata.labels, selector));
        return { items, metadata: {} };
      }
    );
    k8s.listAllResources.mockImplementation(
      async (
        config: { kind: string },
        namespace: string,
        selector?: string
      ) => {
        if (!this.callerHasRbac) throw k8sApiError(403, INTERNAL.k8sBody);
        if (config.kind !== "PipelineRun") {
          throw k8sApiError(404, INTERNAL.k8sBody);
        }
        this.selectors.push(selector ?? "");
        const items = this.runs
          .filter((run) => (run.namespace ?? "edp") === namespace)
          .map(pipelineRunObject)
          .filter((run) =>
            matchesSelector(
              (run.metadata as { labels: Record<string, string> }).labels,
              selector
            )
          );
        return { items, metadata: {} };
      }
    );
  }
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
 * Fake run history at the Tekton Results client boundary. It applies the
 * clauses of a filter, `create_time desc` order and the pages of `pageOf`;
 * an unknown clause fails the request, as the server does. A Result with no
 * end time fails the `summary.end_time` clause, as a NULL does in SQL.
 */
class FakeRunHistory {
  state: "ready" | "notConfigured" | "unreachable" = "ready";
  /** A request whose filter holds this text fails as a network fault. */
  failFilterContaining: string | undefined;
  emptyPagesWithToken = false;
  private results = new Map<string, FakeResult[]>();
  readonly pageSizes: number[] = [];

  archive(...runs: ArchiveFixture[]): void {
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
          ...labelsOf(run),
          ...run.git,
          ...(run.summarizeRerunOf &&
            run.rerunOf !== undefined && {
              "dashboard.tekton.dev/rerunOf": run.rerunOf,
            }),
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
        if (this.state === "unreachable") {
          throw new HttpNetworkError("Tekton Results", {
            cause: new Error(`connect ECONNREFUSED ${INTERNAL.runHistoryUrl}`),
          });
        }
        if (
          this.failFilterContaining &&
          filter?.includes(this.failFilterContaining)
        ) {
          throw new HttpNetworkError("Tekton Results", {
            cause: new Error(`connect ECONNREFUSED ${INTERNAL.runHistoryUrl}`),
          });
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

/** Microseconds of an RFC 3339 time: the precision of the run history. */
function usOf(time: string): bigint {
  const [seconds, fraction = ""] = time.replace("Z", "").split(".");
  return (
    BigInt(Date.parse(`${seconds}Z`)) * 1000n +
    BigInt(fraction.padEnd(6, "0").slice(0, 6))
  );
}

/** Splits `expr` at each `separator` outside parentheses and string literals. */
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

interface ListBody {
  items: Json[];
  nextCursor: string | null;
  archive: string;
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

  ({ app, logLines } = await createRestTestApp("info"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await app.close();
});

function list(query: Record<string, string | number> = {}) {
  const search = new URLSearchParams(
    Object.entries(query).map(([key, value]) => [key, String(value)])
  ).toString();
  return app.inject({
    method: "GET",
    url: `/rest/v1/pipelineruns${search ? `?${search}` : ""}`,
  });
}

async function names(query: Record<string, string | number> = {}) {
  const response = await list(query);
  expect(response.statusCode).toBe(200);
  return (response.json() as ListBody).items.map((item) => item.name);
}

function expectNoInternalText(text: string) {
  expect(text).not.toContain("system:serviceaccount");
  expect(text).not.toContain(INTERNAL.runHistoryUrl);
  expect(text).not.toContain("ECONNREFUSED");
}

const GIT_REVIEW = {
  "app.edp.epam.com/git-branch": "feature/login",
  "app.edp.epam.com/git-target-branch": "main",
  "app.edp.epam.com/git-change-number": "42",
  "app.edp.epam.com/git-change-url":
    "https://git.example.com/team/my-app/-/merge_requests/42",
  "app.edp.epam.com/git-author": "jdoe",
};

const REVIEW_IN_PROGRESS: RunFixture = {
  name: "review-my-app-main-new01",
  creationTimestamp: "2026-12-10T11:00:00Z",
  startTime: "2026-12-10T11:00:02Z",
  project: "my-app",
  type: "review",
  branchResource: "my-app-main",
  git: { ...GIT_REVIEW, "app.edp.epam.com/git-commit-sha": SHA_NEW },
  condition: { status: "Unknown", reason: "Running" },
};

const REVIEW_ARCHIVED: ArchiveFixture = {
  name: "review-my-app-main-old01",
  creationTimestamp: "2026-12-10T09:00:00Z",
  createTime: "2026-12-10T09:01:00Z",
  startTime: "2026-12-10T09:00:02Z",
  completionTime: "2026-12-10T09:05:00Z",
  project: "my-app",
  type: "review",
  branchResource: "my-app-main",
  git: { ...GIT_REVIEW, "app.edp.epam.com/git-commit-sha": SHA_OLD },
  status: "FAILURE",
};

describe("GET /rest/v1/pipelineruns", () => {
  it("returns a run in progress and an archived run in one answer, newest first", async () => {
    cluster.add(REVIEW_IN_PROGRESS);
    history.archive(REVIEW_ARCHIVED);

    const response = await list();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      items: [
        {
          name: "review-my-app-main-new01",
          namespace: "edp",
          project: "my-app",
          branch: "main",
          sourceBranch: "feature/login",
          changeNumber: "42",
          changeUrl: "https://git.example.com/team/my-app/-/merge_requests/42",
          author: "jdoe",
          type: "review",
          pipeline: "github-review",
          deployment: null,
          environment: null,
          status: "Running",
          message: null,
          startTime: "2026-12-10T11:00:02Z",
          completionTime: null,
          commitSha: SHA_NEW,
          rerunOf: null,
          origin: "live",
          portalUrl:
            "http://localhost:8000/c/main/cicd/pipelineruns/edp/review-my-app-main-new01",
        },
        {
          name: "review-my-app-main-old01",
          namespace: "edp",
          project: "my-app",
          branch: "main",
          sourceBranch: "feature/login",
          changeNumber: "42",
          changeUrl: "https://git.example.com/team/my-app/-/merge_requests/42",
          author: "jdoe",
          type: "review",
          pipeline: "github-review",
          deployment: null,
          environment: null,
          status: "Failed",
          message: null,
          startTime: "2026-12-10T09:00:02Z",
          completionTime: "2026-12-10T09:05:00Z",
          commitSha: SHA_OLD,
          rerunOf: null,
          origin: "archived",
          portalUrl:
            "http://localhost:8000/c/main/cicd/pipelineruns/edp/review-my-app-main-old01",
        },
      ],
      nextCursor: null,
      archive: "ready",
    });
  });

  it("returns the Source run from the live label or from a Result that carries it", async () => {
    const sourceName = "r-review-my-app-main-old01";
    cluster.add({
      ...REVIEW_IN_PROGRESS,
      name: `${sourceName}-live`,
      rerunOf: sourceName,
    });
    history.archive(
      { ...REVIEW_ARCHIVED, name: `${sourceName}-old1`, rerunOf: sourceName },
      {
        ...REVIEW_ARCHIVED,
        name: `${sourceName}-old2`,
        rerunOf: sourceName,
        summarizeRerunOf: true,
      }
    );

    const response = await list();

    expect(response.statusCode).toBe(200);
    expect(response.json<ListBody>().items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: `${sourceName}-live`,
          origin: "live",
          rerunOf: sourceName,
        }),
        expect.objectContaining({
          name: `${sourceName}-old1`,
          origin: "archived",
          rerunOf: null,
        }),
        expect.objectContaining({
          name: `${sourceName}-old2`,
          origin: "archived",
          rerunOf: sourceName,
        }),
      ])
    );
  });

  it("returns the live run once when the run history also has it", async () => {
    const ended: RunFixture = {
      ...REVIEW_IN_PROGRESS,
      condition: { status: "True", reason: "Succeeded" },
      completionTime: "2026-12-10T11:04:00Z",
    };
    cluster.add(ended);
    history.archive({
      ...ended,
      createTime: "2026-12-10T11:01:00Z",
      status: "SUCCESS",
    });

    const body = (await list()).json() as ListBody;

    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({
      name: ended.name,
      origin: "live",
      status: "Succeeded",
    });
  });
});

function reviewRun(
  name: string,
  fields: Partial<RunFixture> & { sha: string; created: string }
): RunFixture {
  return {
    name,
    creationTimestamp: fields.created,
    project: "my-app",
    type: "review",
    branchResource: "my-app-main",
    git: { ...GIT_REVIEW, "app.edp.epam.com/git-commit-sha": fields.sha },
    ...fields,
  };
}

const ended = (completionTime: string) => ({
  condition: { status: "True", reason: "Succeeded" },
  completionTime,
});

function portalBuildOf(
  name: string,
  branch: string,
  created: string
): RunFixture {
  return {
    name,
    creationTimestamp: created,
    project: "my-app",
    type: "build",
    pipeline: "github-build",
    git: { ...createResultAnnotations(branch, "team/my-app") },
    ...ended(created),
  };
}

describe("GET /rest/v1/pipelineruns: the Review run of a change", () => {
  const query = { project: "my-app", changeNumber: "42", type: "review" };

  it("gives the run of the newest Revision first, with an item for each Revision", async () => {
    history.archive({
      ...reviewRun("review-rev1", {
        sha: SHA_OLD,
        created: "2026-12-10T09:00:00Z",
      }),
      createTime: "2026-12-10T09:00:40Z",
      status: "SUCCESS",
    });
    cluster.add(
      reviewRun("review-rev2", {
        sha: SHA_NEW,
        created: "2026-12-10T10:00:00Z",
        startTime: "2026-12-10T10:00:01Z",
        ...ended("2026-12-10T10:04:00Z"),
      })
    );
    cluster.add(
      reviewRun("review-other-change", {
        sha: SHA_NEW,
        created: "2026-12-10T10:30:00Z",
        git: {
          ...GIT_REVIEW,
          "app.edp.epam.com/git-change-number": "43",
        },
      })
    );

    const body = (await list(query)).json() as ListBody;

    expect(body.items.map((item) => [item.name, item.commitSha])).toEqual([
      ["review-rev2", SHA_NEW],
      ["review-rev1", SHA_OLD],
    ]);
  });

  it("gives a pending run of the newest Revision first, with status Pending and no start time", async () => {
    cluster.add(
      reviewRun("review-rev1", {
        sha: SHA_OLD,
        created: "2026-12-10T09:00:00Z",
        startTime: "2026-12-10T09:00:01Z",
        condition: { status: "Unknown", reason: "Running" },
      }),
      reviewRun("review-rev2", {
        sha: SHA_NEW,
        created: "2026-12-10T09:00:30Z",
        condition: { status: "Unknown", reason: "PipelineRunPending" },
      })
    );

    const body = (await list(query)).json() as ListBody;

    expect(body.items[0]).toMatchObject({
      name: "review-rev2",
      status: "Pending",
      startTime: null,
      commitSha: SHA_NEW,
    });
  });

  it("gives status 200 and an empty list for a change number with no run", async () => {
    const response = await list({ ...query, changeNumber: "999" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      items: [],
      nextCursor: null,
      archive: "ready",
    });
  });
});

describe("GET /rest/v1/pipelineruns: the Build run from a merge", () => {
  const BUILD_FROM_MERGE: RunFixture = {
    name: "build-my-app-main-merge1",
    creationTimestamp: "2026-12-10T12:00:00Z",
    startTime: "2026-12-10T12:00:01Z",
    project: "my-app",
    type: "build",
    branchResource: "my-app-main",
    pipeline: "github-build",
    git: {
      "app.edp.epam.com/git-branch": "feature/login",
      "app.edp.epam.com/git-target-branch": "main",
      "app.edp.epam.com/git-change-number": "42",
      "app.edp.epam.com/git-commit-sha": SHA_NEW,
    },
    ...ended("2026-12-10T12:06:00Z"),
  };
  const REVIEW = reviewRun("review-rev1", {
    sha: SHA_OLD,
    created: "2026-12-10T11:00:00Z",
    ...ended("2026-12-10T11:05:00Z"),
  });

  it("gives the same Review runs and Build run for the change before and after the archive step", async () => {
    cluster.add(BUILD_FROM_MERGE, REVIEW);
    const query = { project: "my-app", changeNumber: "42" };
    const before = (await list(query)).json() as ListBody;

    history.archive(
      {
        ...BUILD_FROM_MERGE,
        createTime: "2026-12-10T12:01:00Z",
        status: "SUCCESS",
      },
      { ...REVIEW, createTime: "2026-12-10T11:01:00Z", status: "SUCCESS" }
    );
    cluster.remove(BUILD_FROM_MERGE.name);
    cluster.remove(REVIEW.name);
    const after = (await list(query)).json() as ListBody;

    expect(before.items.map((item) => [item.name, item.changeNumber])).toEqual([
      ["build-my-app-main-merge1", "42"],
      ["review-rev1", "42"],
    ]);
    expect(after.items.map((item) => [item.name, item.changeNumber])).toEqual(
      before.items.map((item) => [item.name, item.changeNumber])
    );
    expect(after.items.map((item) => item.origin)).toEqual([
      "archived",
      "archived",
    ]);
  });
});

describe("GET /rest/v1/pipelineruns: the branch filter", () => {
  beforeEach(() => {
    cluster.branches.push({
      name: "my-app-release-1-0-x7k2p",
      project: "my-app",
      branchName: "release/1.0",
    });
  });

  it("finds the runs of a Branch with a slash by its Git branch name, live and archived", async () => {
    const onRelease = {
      branchResource: "my-app-release-1-0-x7k2p",
      git: {
        ...GIT_REVIEW,
        "app.edp.epam.com/git-target-branch": "release/1.0",
        "app.edp.epam.com/git-commit-sha": SHA_NEW,
      },
    };
    cluster.add(
      reviewRun("review-release-live", {
        sha: SHA_NEW,
        created: "2026-12-10T10:00:00Z",
        ...onRelease,
      }),
      reviewRun("review-main-live", {
        sha: SHA_NEW,
        created: "2026-12-10T10:01:00Z",
      })
    );
    history.archive(
      {
        ...reviewRun("review-release-old", {
          sha: SHA_OLD,
          created: "2026-12-10T09:00:00Z",
          ...onRelease,
        }),
        status: "SUCCESS",
      },
      {
        ...reviewRun("review-main-old", {
          sha: SHA_OLD,
          created: "2026-12-10T09:01:00Z",
        }),
        status: "SUCCESS",
      }
    );

    const body = (
      await list({ project: "my-app", branch: "release/1.0" })
    ).json() as ListBody;

    expect(
      body.items.map((item) => [item.name, item.branch, item.origin])
    ).toEqual([
      ["review-release-live", "release/1.0", "live"],
      ["review-release-old", "release/1.0", "archived"],
    ]);
  });
});

describe("GET /rest/v1/pipelineruns: the sourceBranch filter", () => {
  const changeFrom = (sourceBranch: string, changeNumber: string) => ({
    ...GIT_REVIEW,
    "app.edp.epam.com/git-branch": sourceBranch,
    "app.edp.epam.com/git-change-number": changeNumber,
    "app.edp.epam.com/git-commit-sha": SHA_NEW,
  });

  const rows = (body: ListBody) =>
    body.items.map((item) => [item.name, item.sourceBranch, item.branch]);

  it("gives the runs of the changes from that branch, the same runs before and after the archive step", async () => {
    const live = [
      reviewRun("review-feature-x-rev2", {
        sha: SHA_NEW,
        created: "2026-12-10T10:00:00Z",
        git: changeFrom("feature-x", "42"),
        ...ended("2026-12-10T10:05:00Z"),
      }),
      {
        ...reviewRun("build-from-merge-of-feature-x", {
          sha: SHA_NEW,
          created: "2026-12-10T11:00:00Z",
          git: changeFrom("feature-x", "42"),
          ...ended("2026-12-10T11:05:00Z"),
        }),
        type: "build",
      },
      reviewRun("review-feature-y", {
        sha: SHA_NEW,
        created: "2026-12-10T10:30:00Z",
        git: changeFrom("feature-y", "43"),
        ...ended("2026-12-10T10:35:00Z"),
      }),
      portalBuildOf(
        "build-of-branch-feature-x",
        "feature-x",
        "2026-12-10T10:40:00Z"
      ),
    ];
    cluster.add(...live);
    history.archive({
      ...reviewRun("review-feature-x-rev1", {
        sha: SHA_OLD,
        created: "2026-12-10T09:00:00Z",
        git: changeFrom("feature-x", "42"),
      }),
      status: "FAILURE",
    });
    const query = { project: "my-app", sourceBranch: "feature-x" };
    const before = (await list(query)).json() as ListBody;

    history.archive(
      ...live.map((run) => ({ ...run, status: "SUCCESS" as const }))
    );
    for (const run of live) cluster.remove(run.name);
    const after = (await list(query)).json() as ListBody;

    expect(rows(before)).toEqual([
      ["build-from-merge-of-feature-x", "feature-x", "main"],
      ["review-feature-x-rev2", "feature-x", "main"],
      ["review-feature-x-rev1", "feature-x", "main"],
    ]);
    expect(before.items.map((item) => item.origin)).toEqual([
      "live",
      "live",
      "archived",
    ]);
    expect(rows(after)).toEqual(rows(before));
    expect(after.items.map((item) => item.origin)).toEqual([
      "archived",
      "archived",
      "archived",
    ]);
    expect(await names({ ...query, type: "review" })).toEqual([
      "review-feature-x-rev2",
      "review-feature-x-rev1",
    ]);
  });

  it("finds the one run of the branch behind 120 newer archived runs of other branches in one call", async () => {
    for (let i = 0; i < 120; i++) {
      history.archive({
        ...reviewRun(`review-other-${String(i).padStart(3, "0")}`, {
          sha: SHA_OLD,
          created: `2026-12-10T10:${String(i % 60).padStart(2, "0")}:00Z`,
          git: changeFrom(`feature-${i}`, String(100 + i)),
        }),
        status: "SUCCESS",
      });
    }
    history.archive({
      ...reviewRun("review-feature-x", {
        sha: SHA_OLD,
        created: "2026-12-09T09:00:00Z",
        git: changeFrom("feature-x", "42"),
      }),
      status: "SUCCESS",
    });

    const body = (
      await list({ project: "my-app", sourceBranch: "feature-x", limit: 1 })
    ).json() as ListBody;

    expect(body.items.map((item) => item.name)).toEqual(["review-feature-x"]);
    expect(body.nextCursor).toBeNull();
  });

  it("takes a branch name with a quote, on the two stores", async () => {
    cluster.add(
      reviewRun("review-obrien-live", {
        sha: SHA_NEW,
        created: "2026-12-10T10:00:00Z",
        git: changeFrom("feature/o'brien", "42"),
      }),
      reviewRun("review-darcy-live", {
        sha: SHA_NEW,
        created: "2026-12-10T10:01:00Z",
        git: changeFrom("feature/d'arcy", "43"),
      })
    );
    history.archive(
      {
        ...reviewRun("review-obrien-old", {
          sha: SHA_OLD,
          created: "2026-12-10T09:00:00Z",
          git: changeFrom("feature/o'brien", "42"),
        }),
        status: "SUCCESS",
      },
      {
        ...reviewRun("review-darcy-old", {
          sha: SHA_OLD,
          created: "2026-12-10T09:01:00Z",
          git: changeFrom("feature/d'arcy", "43"),
        }),
        status: "SUCCESS",
      }
    );

    expect(
      await names({ project: "my-app", sourceBranch: "feature/o'brien" })
    ).toEqual(["review-obrien-live", "review-obrien-old"]);
  });

  it("gives an empty list for a branch with no change, with no Branch lookup", async () => {
    const gerritBuildOf = (name: string, created: string): RunFixture => ({
      ...portalBuildOf(name, "main", created),
      git: {
        "app.edp.epam.com/git-branch": "main",
        "app.edp.epam.com/git-target-branch": "main",
        "app.edp.epam.com/git-change-number": "42",
        "app.edp.epam.com/git-patchset-number": "3",
      },
    });
    cluster.add(
      portalBuildOf("build-of-branch-main", "main", "2026-12-10T10:00:00Z"),
      gerritBuildOf("build-of-gerrit-change", "2026-12-10T10:01:00Z")
    );
    history.archive(
      {
        ...portalBuildOf(
          "build-of-branch-main-old",
          "main",
          "2026-12-09T10:00:00Z"
        ),
        status: "SUCCESS",
      },
      {
        ...gerritBuildOf("build-of-gerrit-change-old", "2026-12-09T10:01:00Z"),
        status: "SUCCESS",
      }
    );

    for (const sourceBranch of ["main", "not-a-branch-of-the-project"]) {
      const response = await list({ project: "my-app", sourceBranch });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        items: [],
        nextCursor: null,
        archive: "ready",
      });
    }
  });

  it("takes a branch name of 253 characters and refuses 254 with invalid_input", async () => {
    const longest = `feature/${"x".repeat(245)}`;
    history.archive({
      ...reviewRun("review-longest", {
        sha: SHA_OLD,
        created: "2026-12-10T09:00:00Z",
        git: changeFrom(longest, "42"),
      }),
      status: "SUCCESS",
    });

    expect(await names({ project: "my-app", sourceBranch: longest })).toEqual([
      "review-longest",
    ]);
    const tooLong = await list({
      project: "my-app",
      sourceBranch: `${longest}x`,
    });
    expect(tooLong.statusCode).toBe(400);
    expect((tooLong.json() as RestErrorBody).error).toMatchObject({
      reason: "invalid_input",
    });
    expect((tooLong.json() as RestErrorBody).error.message).toContain(
      "`sourceBranch`"
    );
  });

  it("refuses the cursor of the list of another source branch", async () => {
    for (const minute of ["01", "02"]) {
      cluster.add(
        reviewRun(`review-feature-x-${minute}`, {
          sha: SHA_NEW,
          created: `2026-12-10T10:${minute}:00Z`,
          git: changeFrom("feature-x", "42"),
        })
      );
    }
    const query = { project: "my-app", sourceBranch: "feature-x", limit: 1 };
    const { nextCursor } = (await list(query)).json() as ListBody;

    expect(await names({ ...query, cursor: nextCursor as string })).toEqual([
      "review-feature-x-01",
    ]);
    for (const otherList of [
      { ...query, sourceBranch: "feature-y" },
      { project: "my-app", limit: 1 },
    ]) {
      const other = await list({ ...otherList, cursor: nextCursor as string });
      expect(other.statusCode).toBe(400);
      expect((other.json() as RestErrorBody).error.message).toContain(
        "`cursor`"
      );
    }
  });
});

describe("GET /rest/v1/pipelineruns: other filters", () => {
  it("selects by status on the two stores and does not ask the run history for a status in progress", async () => {
    cluster.add(
      reviewRun("review-failed-live", {
        sha: SHA_NEW,
        created: "2026-12-10T10:00:00Z",
        condition: { status: "False", reason: "Failed" },
      }),
      reviewRun("review-running", {
        sha: SHA_NEW,
        created: "2026-12-10T10:05:00Z",
        condition: { status: "Unknown", reason: "Running" },
      })
    );
    history.archive(
      {
        ...reviewRun("review-failed-old", {
          sha: SHA_OLD,
          created: "2026-12-10T09:00:00Z",
        }),
        status: "FAILURE",
      },
      {
        ...reviewRun("review-passed-old", {
          sha: SHA_OLD,
          created: "2026-12-10T09:30:00Z",
        }),
        status: "SUCCESS",
      }
    );

    expect(await names({ status: "Failed" })).toEqual([
      "review-failed-live",
      "review-failed-old",
    ]);
    const pageSizes = history.pageSizes.length;
    expect(await names({ status: "Running" })).toEqual(["review-running"]);
    expect(history.pageSizes).toHaveLength(pageSizes);
  });

  describe("each status value", () => {
    const live = (
      name: string,
      created: string,
      fields: Partial<RunFixture> = {}
    ) => reviewRun(name, { sha: SHA_NEW, created, ...fields });
    const archivedReview = (
      name: string,
      created: string,
      fields: Pick<ArchiveFixture, "status" | "completionTime">
    ): ArchiveFixture => ({
      ...reviewRun(name, { sha: SHA_OLD, created }),
      ...fields,
    });
    const END = "2026-12-10T09:30:00Z";

    beforeEach(() => {
      const noPipeline = live("live-no-pipeline", "2026-12-10T11:04:00Z", {
        condition: { status: "False", reason: "CouldntGetPipeline" },
        completionTime: "2026-12-10T11:04:01Z",
      });
      cluster.add(
        live("live-pending", "2026-12-10T11:07:00Z"),
        live("live-running", "2026-12-10T11:06:00Z", {
          condition: { status: "Unknown", reason: "Running" },
        }),
        live("live-cancelling", "2026-12-10T11:05:00Z", {
          condition: { status: "Unknown", reason: "Cancelled" },
        }),
        noPipeline
      );
      history.archive(
        { ...noPipeline, status: "UNKNOWN" },
        archivedReview("old-succeeded", "2026-12-10T09:07:00Z", {
          status: "SUCCESS",
          completionTime: END,
        }),
        archivedReview("old-failed", "2026-12-10T09:06:00Z", {
          status: "FAILURE",
          completionTime: END,
        }),
        archivedReview("old-failed-no-end-time", "2026-12-10T09:05:00Z", {
          status: "FAILURE",
        }),
        archivedReview("old-timeout", "2026-12-10T09:04:00Z", {
          status: "TIMEOUT",
          completionTime: END,
        }),
        archivedReview("old-cancelled", "2026-12-10T09:03:00Z", {
          status: "CANCELLED",
          completionTime: END,
        }),
        archivedReview("old-no-pipeline", "2026-12-10T09:02:00Z", {
          status: "UNKNOWN",
          completionTime: END,
        }),
        archivedReview("old-no-end-time", "2026-12-10T09:01:00Z", {
          status: "UNKNOWN",
        }),
        archivedReview("old-status-outside-enum", "2026-12-10T09:00:00Z", {
          status: 5,
          completionTime: END,
        })
      );
    });

    it.each([
      ["Pending", ["live-pending"]],
      ["Running", ["live-running"]],
      ["Cancelling", ["live-cancelling"]],
      ["Succeeded", ["old-succeeded"]],
      [
        "Failed",
        [
          "live-no-pipeline",
          "old-failed",
          "old-failed-no-end-time",
          "old-no-pipeline",
        ],
      ],
      ["Timeout", ["old-timeout"]],
      ["Cancelled", ["old-cancelled"]],
      ["Unknown", ["old-no-end-time", "old-status-outside-enum"]],
    ])(
      "gives to the %s filter the runs that the list shows with that status",
      async (status, expected) => {
        const all = (await list({ limit: 50 })).json() as ListBody;
        const filtered = (await list({ status, limit: 50 })).json() as ListBody;

        expect(filtered.items.map((item) => item.name)).toEqual(expected);
        expect(
          all.items
            .filter((item) => item.status === status)
            .map((item) => item.name)
        ).toEqual(expected);
      }
    );

    it("gives the live copy of a run that failed with no summary status once, to the Failed filter", async () => {
      const failed = (
        await list({ status: "Failed", limit: 50 })
      ).json() as ListBody;

      expect(
        failed.items
          .filter((item) => item.name === "live-no-pipeline")
          .map((item) => item.origin)
      ).toEqual(["live"]);
    });
  });

  it("selects by author, type, deployment and Environment", async () => {
    const deploy = (name: string, environment: string): RunFixture => ({
      name,
      creationTimestamp: "2026-12-10T10:00:00Z",
      type: "deploy",
      deployment: "shop",
      environment: `shop-${environment}`,
    });
    cluster.add(deploy("deploy-dev", "dev"), deploy("deploy-qa", "qa"));
    history.archive({
      ...deploy("deploy-dev-old", "dev"),
      creationTimestamp: "2026-12-09T10:00:00Z",
      status: "SUCCESS",
    });
    cluster.add(
      reviewRun("review-by-jdoe", {
        sha: SHA_NEW,
        created: "2026-12-10T08:00:00Z",
      }),
      reviewRun("review-by-other", {
        sha: SHA_NEW,
        created: "2026-12-10T08:01:00Z",
        git: { ...GIT_REVIEW, "app.edp.epam.com/git-author": "asmith" },
      })
    );

    expect(await names({ deployment: "shop", environment: "dev" })).toEqual([
      "deploy-dev",
      "deploy-dev-old",
    ]);
    const byDeployment = (
      await list({ deployment: "shop" })
    ).json() as ListBody;
    expect(
      byDeployment.items.map((item) => [
        item.name,
        item.deployment,
        item.environment,
        item.origin,
      ])
    ).toEqual([
      ["deploy-dev", "shop", "dev", "live"],
      ["deploy-qa", "shop", "qa", "live"],
      ["deploy-dev-old", "shop", "dev", "archived"],
    ]);
    expect(await names({ type: "deploy", deployment: "shop" })).toEqual([
      "deploy-dev",
      "deploy-qa",
      "deploy-dev-old",
    ]);
    expect(await names({ author: "jdoe" })).toEqual(["review-by-jdoe"]);
  });
});

describe("GET /rest/v1/pipelineruns: pages", () => {
  function addRuns(count: number, store: "live" | "archived", hour: number) {
    for (let i = 0; i < count; i++) {
      const run = reviewRun(`run-${store}-${String(i).padStart(2, "0")}`, {
        sha: SHA_NEW,
        created: `2026-12-10T${String(hour).padStart(2, "0")}:${String(i).padStart(2, "0")}:00Z`,
        ...ended(
          `2026-12-10T${String(hour).padStart(2, "0")}:${String(i).padStart(2, "0")}:30Z`
        ),
      });
      if (store === "live") cluster.add(run);
      else history.archive({ ...run, status: "SUCCESS" });
    }
  }

  async function allPages(
    query: Record<string, string | number>,
    maxPages = 50
  ) {
    const pages: string[][] = [];
    let cursor: string | null = null;
    do {
      const response = await list(cursor ? { ...query, cursor } : query);
      expect(response.statusCode).toBe(200);
      const body = response.json() as ListBody;
      pages.push(body.items.map((item) => item.name as string));
      cursor = body.nextCursor;
    } while (cursor && pages.length < maxPages);
    return pages;
  }

  it("gives 10 items at most with no limit", async () => {
    addRuns(12, "live", 10);

    const body = (await list()).json() as ListBody;

    expect(body.items).toHaveLength(10);
    expect(body.nextCursor).not.toBeNull();
  });

  it.each([0, 51])("refuses limit %i with invalid_input", async (limit) => {
    const response = await list({ limit });

    expect(response.statusCode).toBe(400);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      reason: "invalid_input",
    });
    expect((response.json() as RestErrorBody).error.message).toContain(
      "`limit`"
    );
  });

  it("gives each run once over the pages of the two stores, newest first, and null at the end", async () => {
    addRuns(7, "live", 11);
    addRuns(8, "archived", 10);

    const pages = await allPages({ limit: 4 });

    expect(pages.map((page) => page.length)).toEqual([4, 4, 4, 3]);
    const all = pages.flat();
    expect(new Set(all).size).toBe(15);
    expect(all.slice(0, 2)).toEqual(["run-live-06", "run-live-05"]);
    expect(all.at(-1)).toBe("run-archived-00");
  });

  it("gives no duplicate and no gap when a shown live run is archived and a new run starts between two pages", async () => {
    addRuns(3, "live", 11);
    addRuns(3, "archived", 10);

    const first = (await list({ limit: 2 })).json() as ListBody;
    expect(first.items.map((item) => item.name)).toEqual([
      "run-live-02",
      "run-live-01",
    ]);

    history.archive({
      ...reviewRun("run-live-02", {
        sha: SHA_NEW,
        created: "2026-12-10T11:02:00Z",
      }),
      createTime: "2026-12-10T11:02:20Z",
      status: "SUCCESS",
    });
    cluster.remove("run-live-02");
    cluster.add(
      reviewRun("run-new", { sha: SHA_NEW, created: "2026-12-10T12:00:00Z" })
    );

    const rest = await allPages({
      limit: 2,
      cursor: first.nextCursor as string,
    });

    expect(rest.flat()).toEqual([
      "run-live-00",
      "run-archived-02",
      "run-archived-01",
      "run-archived-00",
    ]);
  });

  it("gives each run once when many runs have one creation second", async () => {
    for (const suffix of ["a", "b", "c", "d", "e"]) {
      cluster.add(
        reviewRun(`run-same-${suffix}`, {
          sha: SHA_NEW,
          created: "2026-12-10T11:00:00Z",
        })
      );
    }

    const pages = await allPages({ limit: 2 });

    expect(pages.flat()).toEqual([
      "run-same-a",
      "run-same-b",
      "run-same-c",
      "run-same-d",
      "run-same-e",
    ]);
  });

  it("gives each run once over pages that end inside 150 runs of one creation second", async () => {
    const prefix = "review-my-application-with-a-long-name-main-0000000000-";
    for (let i = 0; i < 150; i++) {
      cluster.add(
        reviewRun(`${prefix}${String(i).padStart(3, "0")}`, {
          sha: SHA_NEW,
          created: "2026-12-10T11:00:00Z",
        })
      );
    }

    const pages = await allPages({ limit: 50 });

    expect(pages.map((page) => page.length)).toEqual([50, 50, 50]);
    expect(new Set(pages.flat()).size).toBe(150);
  });

  it("takes the cursor of a list with no namespace in a call that gives the default namespace", async () => {
    addRuns(3, "live", 11);
    const { nextCursor } = (
      await list({ type: "review", limit: 2 })
    ).json() as ListBody;

    expect(
      await names({
        namespace: "edp",
        type: "review",
        limit: 2,
        cursor: nextCursor as string,
      })
    ).toEqual(["run-live-00"]);
  });

  it("refuses a cursor with a sort key out of range, with invalid_input", async () => {
    addRuns(3, "live", 11);
    const { nextCursor } = (await list({ limit: 1 })).json() as ListBody;
    const forged = JSON.parse(
      Buffer.from(nextCursor as string, "base64url").toString()
    ) as Json;
    forged.k = 8.64e15;

    const response = await list({
      limit: 1,
      cursor: Buffer.from(JSON.stringify(forged)).toString("base64url"),
    });

    expect(response.statusCode).toBe(400);
    expect((response.json() as RestErrorBody).error.reason).toBe(
      "invalid_input"
    );
  });

  function archiveInOneMs(
    count: number,
    name: (i: number) => string,
    endedAs?: (i: number) => TektonResultStatus
  ) {
    for (let i = 0; i < count; i++) {
      history.archive({
        ...reviewRun(name(i), {
          sha: SHA_OLD,
          created: "2026-12-10T09:00:00Z",
        }),
        createTime: `2026-12-10T10:00:00.123${String(i).padStart(3, "0")}Z`,
        ...(endedAs
          ? { completionTime: "2026-12-10T10:00:01Z", status: endedAs(i) }
          : { status: "SUCCESS" }),
      });
    }
  }

  it("gives each archived run once with limit 1 when 55 Results have one millisecond", async () => {
    archiveInOneMs(55, (i) => `run-ms-${String(i).padStart(2, "0")}`);

    const pages = await allPages({ limit: 1 }, 60);

    expect(pages).toHaveLength(55);
    expect(new Set(pages.flat()).size).toBe(55);
    expect(pages[0]).toEqual(["run-ms-54"]);
  });

  it("gives a cursor that the next call takes when 101 Results with long names have one millisecond", async () => {
    archiveInOneMs(
      101,
      (i) =>
        `review-my-application-with-a-long-name-main-0000000000-${String(i).padStart(3, "0")}`
    );

    const pages = await allPages({ limit: 50 });

    expect(pages.map((page) => page.length)).toEqual([50, 50, 1]);
    expect(new Set(pages.flat()).size).toBe(101);
  });

  it("gives only the newest archived run of a reused name, also across pages", async () => {
    const reused = (created: string, createTime: string): ArchiveFixture => ({
      ...reviewRun("run-reused", { sha: SHA_NEW, created }),
      createTime,
      status: "SUCCESS",
    });
    history.archive(
      reused("2026-12-10T11:00:00Z", "2026-12-10T11:00:30Z"),
      reused("2026-12-10T08:00:00Z", "2026-12-10T08:00:30Z")
    );
    addRuns(3, "archived", 10);

    const pages = await allPages({ limit: 1 });

    expect(pages.flat()).toEqual([
      "run-reused",
      "run-archived-02",
      "run-archived-01",
      "run-archived-00",
    ]);
  });

  it("gives each run once when 6 Results have one microsecond and the run history orders them by uid", async () => {
    for (const suffix of ["a", "b", "c", "d", "e", "f"]) {
      history.archive({
        ...reviewRun(`run-same-us-${suffix}`, {
          sha: SHA_OLD,
          created: "2026-12-10T09:00:00Z",
        }),
        createTime: "2026-12-10T10:00:00.123456Z",
        status: "SUCCESS",
      });
    }

    const pages = await allPages({ limit: 1 });

    expect(pages.flat()).toEqual(
      ["f", "e", "d", "c", "b", "a"].map((suffix) => `run-same-us-${suffix}`)
    );
  });

  it("gives each run once when 51 Results have one microsecond, more than one call reads", async () => {
    for (let i = 0; i < 51; i++) {
      history.archive({
        ...reviewRun(`run-big-group-${String(i).padStart(2, "0")}`, {
          sha: SHA_OLD,
          created: "2026-12-10T09:00:00Z",
        }),
        createTime: "2026-12-10T10:00:00.123456Z",
        status: "SUCCESS",
      });
    }

    const pages = await allPages({ limit: 1 }, 60);

    expect(pages).toHaveLength(51);
    expect(new Set(pages.flat()).size).toBe(51);
  });

  it("gives one item for a name with two Results of one microsecond, on one page and over pages", async () => {
    const twin: ArchiveFixture = {
      ...reviewRun("run-twin", {
        sha: SHA_OLD,
        created: "2026-12-10T09:00:00Z",
      }),
      createTime: "2026-12-10T10:00:00.123456Z",
      status: "SUCCESS",
    };
    history.archive(twin, twin);
    addRuns(1, "archived", 8);

    expect((await allPages({ limit: 2 })).flat()).toEqual([
      "run-twin",
      "run-archived-00",
    ]);
    expect((await allPages({ limit: 1 })).flat()).toEqual([
      "run-twin",
      "run-archived-00",
    ]);
  });

  it("moves on after a page whose run history rows were all dropped", async () => {
    for (let i = 0; i < 60; i++) {
      const run = reviewRun(`run-dup-${String(i).padStart(2, "0")}`, {
        sha: SHA_OLD,
        created: "2026-12-01T10:00:00Z",
      });
      cluster.add(run);
      history.archive({
        ...run,
        createTime: `2026-12-10T10:00:00.123${String(i).padStart(3, "0")}Z`,
        status: "SUCCESS",
      });
    }
    history.archive({
      ...reviewRun("run-only-archived", {
        sha: SHA_OLD,
        created: "2026-12-10T08:00:00Z",
      }),
      createTime: "2026-12-10T09:00:00Z",
      status: "SUCCESS",
    });

    const pages = await allPages({ limit: 1 }, 80);

    expect(pages.flat()).toEqual([
      "run-only-archived",
      ...Array.from(
        { length: 60 },
        (_, i) => `run-dup-${String(i).padStart(2, "0")}`
      ),
    ]);
  });

  it("moves on after pages whose run history rows have the Git branch and no change", async () => {
    for (let i = 0; i < 60; i++) {
      history.archive({
        ...portalBuildOf(
          `build-of-branch-${String(i).padStart(2, "0")}`,
          "feature-x",
          "2026-12-10T10:00:00Z"
        ),
        createTime: `2026-12-10T10:00:00.123${String(i).padStart(3, "0")}Z`,
        status: "SUCCESS",
      });
    }
    history.archive({
      ...reviewRun("review-of-the-change", {
        sha: SHA_OLD,
        created: "2026-12-10T08:00:00Z",
        git: { ...GIT_REVIEW, "app.edp.epam.com/git-branch": "feature-x" },
      }),
      createTime: "2026-12-10T09:00:00Z",
      status: "SUCCESS",
    });

    const pages = await allPages(
      { project: "my-app", sourceBranch: "feature-x", limit: 1 },
      80
    );

    expect(pages.flat()).toEqual(["review-of-the-change"]);
    expect(pages.length).toBeGreaterThan(1);
  });

  const endedName = (i: number) => `run-ended-${String(i).padStart(2, "0")}`;

  it("gives each failed run once to the Failed filter when 12 Results with and without a summary status have one millisecond", async () => {
    archiveInOneMs(12, endedName, (i) => (i % 2 === 0 ? "UNKNOWN" : "FAILURE"));
    history.archive({
      ...reviewRun("run-passed", {
        sha: SHA_OLD,
        created: "2026-12-10T09:00:00Z",
      }),
      createTime: "2026-12-10T10:00:00.123500Z",
      completionTime: "2026-12-10T10:00:01Z",
      status: "SUCCESS",
    });

    const pages = await allPages({ status: "Failed", limit: 1 });

    expect(pages.flat()).toEqual(
      Array.from({ length: 12 }, (_, i) => endedName(11 - i))
    );
  });

  it("gives the Unknown filter the run with no end time after 55 ended runs with no summary status", async () => {
    archiveInOneMs(55, endedName, () => "UNKNOWN");
    history.archive({
      ...reviewRun("run-no-end-time", {
        sha: SHA_OLD,
        created: "2026-12-10T08:00:00Z",
      }),
      status: "UNKNOWN",
    });

    const pages = await allPages({ status: "Unknown", limit: 1 });

    expect(pages.flat()).toEqual(["run-no-end-time"]);
    expect(pages.length).toBeGreaterThan(1);
  });

  it("finds the newer copy of each name when another name has 1100 newer copies", async () => {
    const copy = (name: string, createTime: string): ArchiveFixture => ({
      ...reviewRun(name, { sha: SHA_OLD, created: "2026-12-10T08:00:00Z" }),
      createTime,
      status: "SUCCESS",
    });
    for (let i = 0; i < 1100; i++) {
      history.archive(
        copy("run-hot", `2026-12-10T11:00:00.${String(i).padStart(6, "0")}Z`)
      );
    }
    history.archive(
      copy("run-other", "2026-12-10T10:59:00Z"),
      copy("run-hot", "2026-12-10T09:00:00.000001Z"),
      copy("run-other", "2026-12-10T09:00:00Z")
    );

    const pages = await allPages({ limit: 50 }, 60);

    expect(pages.flat()).toEqual(["run-hot", "run-other"]);
  });

  it("keeps one item for each name when the lookup of newer copies fails", async () => {
    const twin: ArchiveFixture = {
      ...reviewRun("run-twin", {
        sha: SHA_OLD,
        created: "2026-12-10T09:00:00Z",
      }),
      createTime: "2026-12-10T10:00:00.123456Z",
      status: "SUCCESS",
    };
    history.archive(twin, twin);
    addRuns(1, "archived", 8);
    history.failFilterContaining = "uid >";

    const first = await list({ limit: 2 });

    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({
      items: [{ name: "run-twin" }],
      archive: "ready",
    });
    expect((await allPages({ limit: 2 })).flat()).toEqual([
      "run-twin",
      "run-archived-00",
    ]);
    expect(logLines.join("\n")).toContain(
      "run history of namespace 'edp' unreachable"
    );
  });

  it("refuses a cursor whose run history place has a uid that is not a UUID, with invalid_input", async () => {
    addRuns(3, "archived", 10);
    const { nextCursor } = (await list({ limit: 1 })).json() as ListBody;
    const forged = JSON.parse(
      Buffer.from(nextCursor as string, "base64url").toString()
    ) as { h: { u: string } };
    forged.h.u = "x' || true || uid == 'y";

    const response = await list({
      limit: 1,
      cursor: Buffer.from(JSON.stringify(forged)).toString("base64url"),
    });

    expect(response.statusCode).toBe(400);
    expect((response.json() as RestErrorBody).error.reason).toBe(
      "invalid_input"
    );
  });

  it("asks the run history for 5 items or more with limit 1", async () => {
    addRuns(2, "archived", 10);

    const response = await list({ limit: 1 });

    expect(response.statusCode).toBe(200);
    expect(
      (response.json() as ListBody).items.map((item) => item.name)
    ).toEqual(["run-archived-01"]);
    expect(Math.min(...history.pageSizes)).toBeGreaterThanOrEqual(5);
  });

  it("refuses a cursor that is not a nextCursor, and a cursor of a list with other filters", async () => {
    addRuns(3, "live", 11);
    const { nextCursor } = (await list({ limit: 1 })).json() as ListBody;

    for (const query of [
      { cursor: "not-a-cursor" } as Record<string, string>,
      { cursor: nextCursor as string, type: "build" },
    ]) {
      const response = await list(query);
      expect(response.statusCode).toBe(400);
      expect((response.json() as RestErrorBody).error).toMatchObject({
        reason: "invalid_input",
      });
      expect((response.json() as RestErrorBody).error.message).toContain(
        "`cursor`"
      );
    }
  });
});

describe("GET /rest/v1/pipelineruns: the run history state", () => {
  beforeEach(() => {
    cluster.add(REVIEW_IN_PROGRESS);
    history.archive(REVIEW_ARCHIVED);
  });

  it("gives the live runs and notConfigured with no run history address", async () => {
    history.state = "notConfigured";

    const response = await list();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      items: [{ name: REVIEW_IN_PROGRESS.name, origin: "live" }],
      archive: "notConfigured",
    });
  });

  it("ends the run history read at an empty page that has a page token", async () => {
    history.emptyPagesWithToken = true;

    const response = await list();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      items: [{ name: REVIEW_IN_PROGRESS.name }],
      nextCursor: null,
      archive: "ready",
    });
  });

  it("gives the live runs and unreachable when the run history does not answer, with no internal text", async () => {
    history.state = "unreachable";

    const response = await list();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      items: [{ name: REVIEW_IN_PROGRESS.name }],
      archive: "unreachable",
    });
    expectNoInternalText(response.body);
    expect(logLines.join("\n")).toContain("ECONNREFUSED");
  });
});

describe("GET /rest/v1/pipelineruns: errors", () => {
  it("gives 403 permission_denied with the verb list, not the archived runs, to a Caller with no list permission", async () => {
    history.archive(REVIEW_ARCHIVED);
    cluster.callerHasRbac = false;

    const response = await list();

    expect(response.statusCode).toBe(403);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "FORBIDDEN",
      reason: "permission_denied",
      message:
        "The Caller has no permission to list PipelineRuns in the namespace edp. " +
        "A platform administrator gives this permission. A call with the same token fails.",
    });
    expectNoInternalText(response.body);
  });

  it("gives project_not_found for a Project that does not exist, with no word codebase", async () => {
    const response = await list({ project: "no-app", changeNumber: "42" });

    expect(response.statusCode).toBe(404);
    const { error } = response.json() as RestErrorBody;
    expect(error).toMatchObject({ reason: "project_not_found" });
    expect(error.message).toBe("The namespace edp has no Project no-app.");
  });

  it("gives branch_not_found for a Branch that the Project does not have", async () => {
    const response = await list({ project: "my-app", branch: "release/9.9" });

    expect(response.statusCode).toBe(404);
    const { error } = response.json() as RestErrorBody;
    expect(error).toMatchObject({ reason: "branch_not_found" });
    expect(error.message).toBe("The Project my-app has no Branch release/9.9.");
  });

  it("gives branch_not_found for a Branch resource whose spec names a different Project", async () => {
    cluster.branches.push({
      name: "other-app-hotfix",
      project: "other-app",
      branchName: "hotfix",
      labelProject: "my-app",
    });

    const response = await list({ project: "my-app", branch: "hotfix" });

    expect(response.statusCode).toBe(404);
    expect((response.json() as RestErrorBody).error).toMatchObject({
      reason: "branch_not_found",
      message: "The Project my-app has no Branch hotfix.",
    });
  });

  it("takes a Git branch name with a quote, as the build route does", async () => {
    cluster.branches.push({
      name: "my-app-feature-obrien-k2x9z",
      project: "my-app",
      branchName: "feature/o'brien",
    });
    cluster.add({
      ...reviewRun("review-obrien", {
        sha: SHA_NEW,
        created: "2026-12-10T10:00:00Z",
      }),
      branchResource: "my-app-feature-obrien-k2x9z",
    });

    expect(
      await names({ project: "my-app", branch: "feature/o'brien" })
    ).toEqual(["review-obrien"]);
    const missing = await list({ project: "my-app", branch: "feature/d'arcy" });
    expect(missing.statusCode).toBe(404);
    expect((missing.json() as RestErrorBody).error.reason).toBe(
      "branch_not_found"
    );
  });

  it.each([
    [{ changeNumber: "42" }, "`changeNumber` needs project."],
    [{ branch: "main" }, "`branch` needs project."],
    [{ sourceBranch: "feature-x" }, "`sourceBranch` needs project."],
    [{ environment: "dev" }, "`environment` needs deployment."],
  ])("gives 400 invalid_input for %o", async (query, rule) => {
    const response = await list(query);

    expect(response.statusCode).toBe(400);
    const { error } = response.json() as RestErrorBody;
    expect(error).toMatchObject({ reason: "invalid_input" });
    expect(error.message).toContain(rule);
  });

  it("refuses an author with a quote, with invalid_input", async () => {
    const response = await list({ author: "o'brien" });

    expect(response.statusCode).toBe(400);
    expect((response.json() as RestErrorBody).error).toEqual({
      code: "BAD_REQUEST",
      reason: "invalid_input",
      message:
        "The input is not valid. `author` must not hold quotes, backticks, backslashes or control characters.",
    });
  });
});
