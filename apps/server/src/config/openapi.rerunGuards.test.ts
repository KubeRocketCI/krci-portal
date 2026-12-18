import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { k8sApiError } from "@my-project/trpc/__mocks__/k8sApiError.js";
import { MAX_RUN_HISTORY_PAGES } from "@my-project/trpc/facades/pipelineRun/list.js";
import { MAX_NEWER_RUN_READS } from "@my-project/trpc/facades/pipelineRun/newerRun.js";
import { MIN_RUN_HISTORY_PAGE_SIZE } from "@my-project/trpc/facades/pipelineRun/runHistory.js";
import {
  codebaseBranchObject,
  codebaseObject,
  FakeResources,
  staleCondition,
  type CodebaseBranchFixture,
} from "./__fixtures__/k8sResources.js";
import {
  FakeRunHistory,
  INTERNAL,
  pipelineRunObject,
  type RunFixture,
} from "./__fixtures__/pipelineRunStores.js";
import {
  createRestTestApp,
  expectNoInternalText,
  logLineOf,
  logLinesOf,
  type RestErrorBody,
} from "./__fixtures__/restTestApp.js";
import {
  FakeRunResults,
  type ArchivedRunFixture,
} from "./__fixtures__/runResults.js";

const k8s = vi.hoisted(() => ({
  KubeConfig: {},
  getResource: vi.fn(),
  listResource: vi.fn(),
  listAllResources: vi.fn(),
  createResource: vi.fn(),
  checkSelfSubjectAccess: vi.fn(),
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

const SOURCE = "build-my-app-main-aaaaa";
const NEWER = "build-my-app-main-zzzzz";
const PAGE = MIN_RUN_HISTORY_PAGE_SIZE;
const PROJECT = "my-app";
const BRANCH = "my-app-main";
const PIPELINE = "build-pipeline";

const ENDED = { type: "Succeeded", status: "True", reason: "Succeeded" };
const RUNNING = { type: "Succeeded", status: "Unknown", reason: "Running" };
const CANCELLING = {
  type: "Succeeded",
  status: "Unknown",
  reason: "CancelledRunFinally",
};

function runLabels(type: string | undefined, branch: string | undefined) {
  return {
    "app.edp.epam.com/codebase": PROJECT,
    ...(type === undefined ? {} : { "app.edp.epam.com/pipelinetype": type }),
    ...(branch === undefined
      ? {}
      : { "app.edp.epam.com/codebasebranch": branch }),
  };
}

function buildRun(name: string, over: Partial<RunFixture> = {}): RunFixture {
  return {
    name,
    creationTimestamp: "2026-12-10T10:00:00Z",
    labels: runLabels("build", BRANCH),
    pipeline: PIPELINE,
    spec: {
      pipelineRef: { name: PIPELINE },
      params: [{ name: "version", value: "old" }],
    },
    condition: ENDED,
    ...over,
  };
}

let app: FastifyInstance;
let logLines: string[];
let cluster: FakeResources;
let records: FakeRunHistory;
let results: FakeRunResults;

function addRuns(...runs: RunFixture[]): void {
  cluster.add(...runs.map(pipelineRunObject));
}

function archiveBuild(
  name: string,
  createTime: string,
  over: Partial<ArchivedRunFixture> = {}
): void {
  results.archive({
    name,
    creationTimestamp: createTime,
    createTime,
    project: PROJECT,
    type: "build",
    branchResource: BRANCH,
    pipeline: PIPELINE,
    status: "SUCCESS",
    completionTime: "2026-12-10T12:00:00Z",
    ...over,
  });
}

function archiveSourceCopy(): void {
  archiveBuild(SOURCE, "2026-12-10T10:30:00Z", {
    creationTimestamp: "2026-12-10T10:00:00Z",
    completionTime: "2026-12-10T11:00:00Z",
  });
}

const DEPLOY_SOURCE = "deploy-my-pipe-dev-aaaaa";
const DEPLOY_NEWER = "deploy-my-pipe-dev-zzzzz";
const DEPLOYMENT = "my-pipe";
const ENVIRONMENT = "my-pipe-dev";
const DEPLOY_PIPELINE = "deploy-pipeline";
const ENDED_AT = "2026-12-10T10:05:00Z";

const RUNNING_RUN = { condition: RUNNING, completionTime: undefined };
const CANCELLING_RUN = { condition: CANCELLING, completionTime: undefined };
const NOT_STARTED_RUN = { condition: undefined, completionTime: undefined };

function environmentLabels(
  type: string | undefined,
  over: { deployment?: string | null; environment?: string | null } = {}
) {
  const { deployment = DEPLOYMENT, environment = ENVIRONMENT } = over;
  return {
    ...(type === undefined ? {} : { "app.edp.epam.com/pipelinetype": type }),
    ...(deployment === null
      ? {}
      : { "app.edp.epam.com/cdpipeline": deployment }),
    ...(environment === null
      ? {}
      : { "app.edp.epam.com/cdstage": environment }),
  };
}

function environmentRun(
  name: string,
  type: string | undefined,
  over: Partial<RunFixture> = {}
): RunFixture {
  return {
    name,
    creationTimestamp: "2026-12-10T10:00:00Z",
    labels: environmentLabels(type),
    pipeline: DEPLOY_PIPELINE,
    spec: { pipelineRef: { name: DEPLOY_PIPELINE } },
    condition: ENDED,
    completionTime: ENDED_AT,
    ...over,
  };
}

function deployRun(name: string, over: Partial<RunFixture> = {}): RunFixture {
  return environmentRun(name, "deploy", over);
}

function cleanRun(name: string, over: Partial<RunFixture> = {}): RunFixture {
  return environmentRun(name, "clean", over);
}

function archiveEnvironmentRun(
  name: string,
  createTime: string,
  over: Partial<ArchivedRunFixture> = {}
): void {
  results.archive({
    name,
    creationTimestamp: createTime,
    createTime,
    type: "deploy",
    deployment: DEPLOYMENT,
    environment: ENVIRONMENT,
    pipeline: DEPLOY_PIPELINE,
    status: "SUCCESS",
    completionTime: ENDED_AT,
    ...over,
  });
}

function replaceBranch(over: Partial<CodebaseBranchFixture>): void {
  cluster.remove("CodebaseBranch", BRANCH);
  cluster.add(
    codebaseBranchObject({
      name: BRANCH,
      project: PROJECT,
      branch: "main",
      ...over,
    })
  );
}

function failList(
  kind: string,
  status: number,
  ...lists: ("listResource" | "listAllResources")[]
): void {
  for (const list of lists) {
    const installed = k8s[list].getMockImplementation()!;
    k8s[list].mockImplementation(
      async (config: { kind: string }, namespace: string, selector: string) => {
        if (config.kind === kind) throw k8sApiError(status, INTERNAL.k8sBody);
        return installed(config, namespace, selector);
      }
    );
  }
}

beforeEach(async () => {
  vi.clearAllMocks();
  for (const fake of Object.values(k8s)) {
    if (vi.isMockFunction(fake)) fake.mockReset();
  }
  vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "edp");
  vi.stubEnv("DEFAULT_CLUSTER_NAME", "main");
  cluster = new FakeResources();
  cluster.install(k8s);
  cluster.add(
    codebaseObject({ name: PROJECT, defaultBranch: "master" }),
    codebaseBranchObject({ name: BRANCH, project: PROJECT, branch: "main" }),
    {
      apiVersion: "tekton.dev/v1",
      kind: "Pipeline",
      metadata: { name: PIPELINE, namespace: "edp" },
      spec: { params: [{ name: "version", type: "string" }] },
    },
    {
      apiVersion: "tekton.dev/v1",
      kind: "Pipeline",
      metadata: { name: DEPLOY_PIPELINE, namespace: "edp" },
      spec: { params: [] },
    }
  );
  records = new FakeRunHistory();
  results = new FakeRunResults();
  runHistoryPort.clientOf = (namespace) => ({
    ...(records.client(namespace) as object),
    ...(results.client(namespace) as object),
  });
  ({ app, logLines } = await createRestTestApp("warn"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await app.close();
});

function rerun(payload: Record<string, unknown> = {}, name: string = SOURCE) {
  return app.inject({
    method: "POST",
    url: `/rest/v1/pipelineruns/${name}/reruns`,
    payload,
  });
}

type Answer = Awaited<ReturnType<typeof rerun>>;

function expectRefused(
  res: Answer,
  status: number,
  reason: string
): RestErrorBody["error"] {
  expect(res.statusCode).toBe(status);
  const { error } = res.json<RestErrorBody>();
  expect(error.reason).toBe(reason);
  expect(k8s.createResource).not.toHaveBeenCalled();
  return error;
}

function expectCreated(res: Answer, source: string = SOURCE) {
  expect(res.statusCode).toBe(201);
  expect(res.json()).toMatchObject({
    kind: "created",
    pipelineRun: { rerunOf: source },
  });
  expect(k8s.createResource).toHaveBeenCalledOnce();
}

function expectNoGuardReads() {
  expect(k8s.getResource.mock.calls.map(([config]) => config.kind)).toEqual([
    "PipelineRun",
    "Pipeline",
  ]);
  expect(k8s.listResource).not.toHaveBeenCalled();
  expect(k8s.listAllResources).not.toHaveBeenCalled();
  expect(results.pageSizes).toEqual([]);
}

/** The list drops each archived copy: a live run has its name. */
function archivedCopies(
  count: number,
  live: (name: string, over: Partial<RunFixture>) => RunFixture,
  archive: (name: string, createTime: string) => void,
  prefix: string
): void {
  for (let i = 0; i < count; i++) {
    const name = `${prefix}-c${String(i).padStart(4, "0")}`;
    addRuns(live(name, { creationTimestamp: "2026-12-10T09:00:00Z" }));
    archive(
      name,
      `2026-12-10T11:${String(30 + Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}Z`
    );
  }
}

describe("POST /rest/v1/pipelineruns/{name}/reruns of a Build run: the Branch", () => {
  it("passes for the newest Build run of the Branch, beside older live and archived runs of it", async () => {
    addRuns(
      buildRun(SOURCE, { creationTimestamp: "2026-12-10T10:00:00Z" }),
      buildRun("build-my-app-main-bbbbb", {
        creationTimestamp: "2026-12-10T09:00:00Z",
      })
    );
    archiveBuild("build-my-app-main-ccccc", "2026-12-10T08:00:00Z");

    expectCreated(await rerun());
  });

  it("gives 404 branch_not_found for a Branch label that no Branch has", async () => {
    addRuns(buildRun(SOURCE, { labels: runLabels("build", "my-app-gone") }));

    const error = expectRefused(await rerun(), 404, "branch_not_found");
    expect(error.code).toBe("NOT_FOUND");
    expect(error.message).toContain(PROJECT);
  });

  it("gives 404 branch_not_found for a Branch of another Project", async () => {
    cluster.add(
      codebaseBranchObject({
        name: "other-app-hotfix",
        project: "other-app",
        branch: "hotfix",
        labelProject: PROJECT,
      })
    );
    addRuns(
      buildRun(SOURCE, { labels: runLabels("build", "other-app-hotfix") })
    );

    expectRefused(await rerun(), 404, "branch_not_found");
  });

  it.each([
    ["with a status that is not created", { status: "failed" }],
    ["just after create, with no status", null],
  ])("gives 409 branch_not_ready for a Branch %s", async (_, status) => {
    replaceBranch({
      status:
        status === null
          ? null
          : { ...status, action: "ci_configuration", result: "error" },
    });
    addRuns(buildRun(SOURCE));

    const error = expectRefused(await rerun(), 409, "branch_not_ready");
    expect(error).toEqual({
      code: "CONFLICT",
      reason: "branch_not_ready",
      message:
        "The Branch main of the Project my-app is not ready. A build can start when the status of the Branch is created.",
    });
  });

  it("gives 409 branch_stale for a stale Branch", async () => {
    replaceBranch({
      staleMark: { label: true, condition: staleCondition(true) },
    });
    addRuns(buildRun(SOURCE));

    const error = expectRefused(await rerun(), 409, "branch_stale");
    expect(error.code).toBe("CONFLICT");
    expect(error.message).toContain("did not find the Git branch main");
  });

  it("checks a Branch that is not ready before a build in progress", async () => {
    replaceBranch({ status: { status: "failed" } });
    addRuns(
      buildRun(SOURCE),
      buildRun("build-my-app-main-bbbbb", { condition: RUNNING })
    );

    expectRefused(await rerun(), 409, "branch_not_ready");
  });
});

describe("POST /rest/v1/pipelineruns/{name}/reruns of a Build run: a build in progress", () => {
  it.each([
    ["running", RUNNING],
    ["cancelling", CANCELLING],
    ["with no status yet", undefined],
  ])(
    "gives 409 build_in_progress with the rule of the build route for another Build run of the Branch that is %s",
    async (_, condition) => {
      addRuns(
        buildRun(SOURCE),
        buildRun("build-my-app-main-bbbbb", {
          creationTimestamp: "2026-12-10T09:00:00Z",
          condition,
        })
      );

      const error = expectRefused(await rerun(), 409, "build_in_progress");
      expect(error).toEqual({
        code: "CONFLICT",
        reason: "build_in_progress",
        message:
          "A build of this Branch is in progress: the PipelineRun build-my-app-main-bbbbb in the namespace edp. " +
          "Start a new build after this PipelineRun ends.",
      });
    }
  );

  it.each([
    ["running", RUNNING],
    ["just created, with no status", undefined],
  ])(
    "gives 409 build_in_progress naming a Source run that is %s",
    async (_, condition) => {
      addRuns(buildRun(SOURCE, { condition }));

      const error = expectRefused(await rerun(), 409, "build_in_progress");
      expect(error.message).toContain(
        `the PipelineRun ${SOURCE} in the namespace`
      );
    }
  );

  it("names the run in progress beside a newer ended run", async () => {
    addRuns(
      buildRun(SOURCE),
      buildRun("build-my-app-main-bbbbb", {
        creationTimestamp: "2026-12-10T11:00:00Z",
      }),
      buildRun("build-my-app-main-ccccc", {
        creationTimestamp: "2026-12-10T09:00:00Z",
        condition: RUNNING,
      })
    );

    const error = expectRefused(await rerun(), 409, "build_in_progress");
    expect(error.message).toContain("build-my-app-main-ccccc");
  });

  it("is not stopped by a build in progress of another Branch or by an ended build of this Branch", async () => {
    cluster.add(
      codebaseBranchObject({
        name: "my-app-release",
        project: PROJECT,
        branch: "release/1.0",
      })
    );
    addRuns(
      buildRun(SOURCE),
      buildRun("build-my-app-release-bbbbb", {
        labels: runLabels("build", "my-app-release"),
        creationTimestamp: "2026-12-10T09:00:00Z",
        condition: RUNNING,
      }),
      buildRun("build-my-app-main-ccccc", {
        creationTimestamp: "2026-12-10T09:30:00Z",
        condition: { type: "Succeeded", status: "False", reason: "Failed" },
      })
    );

    expectCreated(await rerun());
  });
});

describe("POST /rest/v1/pipelineruns/{name}/reruns of a Build run: a newer Build run", () => {
  it("gives 409 rerun_superseded for a newer live Build run of the Branch, and names it", async () => {
    addRuns(
      buildRun(SOURCE),
      buildRun("build-my-app-main-bbbbb", {
        creationTimestamp: "2026-12-10T11:00:00Z",
      })
    );

    const error = expectRefused(await rerun(), 409, "rerun_superseded");
    expect(error.code).toBe("CONFLICT");
    expect(error.message).toContain("build-my-app-main-bbbbb");
  });

  it("gives 409 rerun_superseded for a newer archived Build run of the Branch", async () => {
    addRuns(buildRun(SOURCE));
    archiveBuild("build-my-app-main-bbbbb", "2026-12-10T11:00:00Z");

    const error = expectRefused(await rerun(), 409, "rerun_superseded");
    expect(error.message).toContain("build-my-app-main-bbbbb");
  });

  it("gives 409 rerun_superseded for an archived Source run and a newer live run", async () => {
    records.archive(buildRun(SOURCE));
    addRuns(
      buildRun("build-my-app-main-bbbbb", {
        creationTimestamp: "2026-12-10T11:00:00Z",
      })
    );

    expectRefused(await rerun(), 409, "rerun_superseded");
  });

  it("passes when the other Build runs of the Branch are older, equal in time, or of another Branch", async () => {
    cluster.add(
      codebaseBranchObject({
        name: "my-app-release",
        project: PROJECT,
        branch: "release/1.0",
      })
    );
    addRuns(
      buildRun(SOURCE),
      buildRun("build-my-app-main-bbbbb", {
        creationTimestamp: "2026-12-10T10:00:00Z",
      }),
      buildRun("build-my-app-release-ccccc", {
        labels: runLabels("build", "my-app-release"),
        creationTimestamp: "2026-12-10T11:00:00Z",
      })
    );
    archiveBuild("build-my-app-release-ddddd", "2026-12-10T11:30:00Z", {
      branchResource: "my-app-release",
    });

    expectCreated(await rerun());
  });

  it("checks a build in progress before a newer run", async () => {
    addRuns(
      buildRun(SOURCE),
      buildRun("build-my-app-main-bbbbb", {
        creationTimestamp: "2026-12-10T11:00:00Z",
        condition: RUNNING,
      })
    );

    expectRefused(await rerun(), 409, "build_in_progress");
  });
});

describe("POST /rest/v1/pipelineruns/{name}/reruns: a run with no guard", () => {
  it("passes for a Build run with no Branch label, beside a newer Build run", async () => {
    addRuns(
      buildRun(SOURCE, { labels: runLabels("build", undefined) }),
      buildRun("build-my-app-main-bbbbb", {
        creationTimestamp: "2026-12-10T11:00:00Z",
        condition: RUNNING,
      })
    );

    expectCreated(await rerun());
    expectNoGuardReads();
  });

  it.each(["review", "security", "release", "tests", undefined])(
    "passes for a run of the type %s with the Branch of a Build run in progress",
    async (type) => {
      addRuns(
        buildRun(SOURCE, { labels: runLabels(type, BRANCH) }),
        buildRun("build-my-app-main-bbbbb", {
          creationTimestamp: "2026-12-10T11:00:00Z",
          condition: RUNNING,
        }),
        buildRun("build-my-app-main-ccccc", {
          labels: runLabels(type, BRANCH),
          creationTimestamp: "2026-12-10T11:30:00Z",
          condition: RUNNING,
        })
      );

      expectCreated(await rerun());
      expectNoGuardReads();
    }
  );

  it("passes for a Review run that is in progress", async () => {
    addRuns(
      buildRun(SOURCE, {
        labels: runLabels("review", BRANCH),
        condition: RUNNING,
      })
    );

    expectCreated(await rerun());
    expectNoGuardReads();
  });
});

describe("POST /rest/v1/pipelineruns/{name}/reruns of a Build run: the guards and the other answers", () => {
  it.each([
    [
      "a Branch that is not ready",
      () => replaceBranch({ status: { status: "failed" } }),
    ],
    [
      "a stale Branch",
      () =>
        replaceBranch({
          staleMark: { label: true, condition: staleCondition(true) },
        }),
    ],
    [
      "a build in progress",
      () =>
        addRuns(buildRun("build-my-app-main-bbbbb", { condition: RUNNING })),
    ],
    [
      "a newer Build run",
      () =>
        addRuns(
          buildRun("build-my-app-main-bbbbb", {
            creationTimestamp: "2026-12-10T11:00:00Z",
          })
        ),
    ],
  ])("a dry run answers the manifest for %s", async (_, arrange) => {
    addRuns(buildRun(SOURCE));
    arrange();

    const res = await rerun({ dryRun: true });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ kind: "dryRun" });
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("gives permission_denied for create access before any read", async () => {
    cluster.createDenied.add("pipelineruns");
    addRuns(buildRun(SOURCE));

    expectRefused(await rerun(), 403, "permission_denied");
    expect(k8s.getResource).not.toHaveBeenCalled();
  });

  it("gives permission_denied with the verb list when the Caller can read a PipelineRun but not list them", async () => {
    addRuns(buildRun(SOURCE));
    failList("PipelineRun", 403, "listResource", "listAllResources");

    const error = expectRefused(await rerun(), 403, "permission_denied");
    expect(error.message).toContain("permission to list PipelineRuns");
  });

  it.each([
    ["Codebase", "get Projects"],
    ["CodebaseBranch", "list Branches"],
  ])(
    "gives permission_denied when the Caller cannot read the %s of the Build run",
    async (kind, right) => {
      cluster.forbiddenKinds.add(kind);
      addRuns(buildRun(SOURCE));

      const error = expectRefused(await rerun(), 403, "permission_denied");
      expect(error.message).toContain(
        `permission to ${right} in the namespace edp`
      );
    }
  );

  it("carries x-request-id and logs the internal error of a refusal under that id", async () => {
    addRuns(
      buildRun(SOURCE),
      buildRun("build-my-app-main-bbbbb", { condition: RUNNING })
    );

    const res = await rerun();

    expect(res.statusCode).toBe(409);
    expect(
      logLineOf(
        logLines,
        res,
        "a build is already running for branch 'main' of codebase 'my-app'"
      )
    ).toBeDefined();
  });
});

describe("POST /rest/v1/pipelineruns/{name}/reruns of a Build run: the newest run in the stores", () => {
  const archivedBuildCopies = (count: number) =>
    archivedCopies(count, buildRun, archiveBuild, "build-my-app-main");

  it("passes for an archived run that has the time of the Source run", async () => {
    addRuns(buildRun(SOURCE));
    archiveBuild("build-my-app-main-bbbbb", "2026-12-10T10:00:00Z");

    expectCreated(await rerun());
  });

  it("finds a newer archived run on the second page of the run history", async () => {
    addRuns(buildRun(SOURCE));
    archivedBuildCopies(PAGE);
    archiveBuild(NEWER, "2026-12-10T11:00:00Z");

    const error = expectRefused(await rerun(), 409, "rerun_superseded");

    expect(error.message).toContain(NEWER);
    expect(results.pageSizes.length).toBeGreaterThan(1);
  });

  it("follows the cursor of a read in which each row is dropped", async () => {
    addRuns(buildRun(SOURCE));
    archivedBuildCopies(MAX_RUN_HISTORY_PAGES * PAGE + PAGE);
    archiveBuild(NEWER, "2026-12-10T11:00:00Z");

    const error = expectRefused(await rerun(), 409, "rerun_superseded");

    expect(error.message).toContain(NEWER);
    expect(results.pageSizes.length).toBeGreaterThan(MAX_RUN_HISTORY_PAGES);
  });

  it("gives up with no refusal when the list gives no other run in the reads of the limit, and logs it", async () => {
    addRuns(buildRun(SOURCE));
    archivedBuildCopies(
      MAX_NEWER_RUN_READS * MAX_RUN_HISTORY_PAGES * PAGE + PAGE
    );

    const res = await rerun();

    expectCreated(res);
    expect(logLineOf(logLines, res, "gave up")).toBeDefined();
  });

  it("skips the archived copy of the Source run when it is the newest", async () => {
    records.archive(buildRun(SOURCE));
    archiveSourceCopy();

    expectCreated(await rerun());
  });

  it("refuses an archived Source run for a live run created after it, below its archived copy in the list", async () => {
    records.archive(buildRun(SOURCE));
    archiveSourceCopy();
    addRuns(buildRun(NEWER, { creationTimestamp: "2026-12-10T10:15:00Z" }));

    const error = expectRefused(await rerun(), 409, "rerun_superseded");

    expect(error.message).toContain(NEWER);
  });

  it("refuses a second Rerun of the Source run for the first Rerun, once it has ended", async () => {
    addRuns(buildRun(SOURCE));
    const first = await rerun();
    expectCreated(first);
    const firstName = first.json<{ pipelineRun: { name: string } }>()
      .pipelineRun.name;
    k8s.createResource.mockClear();

    const running = await rerun();
    expect(running.json<RestErrorBody>().error).toMatchObject({
      reason: "build_in_progress",
      message: expect.stringContaining(firstName),
    });

    cluster.remove("PipelineRun", firstName);
    addRuns(buildRun(firstName, { creationTimestamp: "2026-12-10T10:05:00Z" }));
    const error = expectRefused(await rerun(), 409, "rerun_superseded");
    expect(error.message).toContain(firstName);
  });

  it("passes for a Codebase just after create, with no status", async () => {
    cluster.remove("Codebase", PROJECT);
    cluster.add(
      codebaseObject({ name: PROJECT, defaultBranch: "master", status: null })
    );
    addRuns(buildRun(SOURCE));

    expectCreated(await rerun());
  });

  it("passes when another Branch resource has the same Git branch name", async () => {
    cluster.add(
      codebaseBranchObject({
        name: "my-app-main-copy",
        project: PROJECT,
        branch: "main",
      })
    );
    addRuns(buildRun(SOURCE));

    expectCreated(await rerun());
  });

  it("gives 404 project_not_found for a Project label that has no Project", async () => {
    cluster.remove("Codebase", PROJECT);
    addRuns(buildRun(SOURCE));

    expectRefused(await rerun(), 404, "project_not_found");
  });

  it("names the newer run in full for the longest names", async () => {
    const project = "p".repeat(63);
    const branchResource = "b".repeat(63);
    const source = "s".repeat(253);
    const newer = "n".repeat(253);
    cluster.add(
      codebaseObject({ name: project, defaultBranch: "master" }),
      codebaseBranchObject({
        name: branchResource,
        project,
        branch: "main",
      })
    );
    const labels = {
      "app.edp.epam.com/codebase": project,
      "app.edp.epam.com/pipelinetype": "build",
      "app.edp.epam.com/codebasebranch": branchResource,
    };
    addRuns(
      buildRun(source, { labels }),
      buildRun(newer, { labels, creationTimestamp: "2026-12-10T11:00:00Z" })
    );

    const res = await rerun({}, source);

    const error = expectRefused(res, 409, "rerun_superseded");
    expect(error.message).toContain(`PipelineRun ${newer} in the namespace`);
    expect(error.message).toContain(`PipelineRun ${source} can build`);
  });

  it("gives branch_not_found with the status phrase for a Branch label that is not a label value", async () => {
    addRuns(buildRun(SOURCE, { labels: runLabels("build", 'my"app') }));

    const res = await rerun();

    expect(res.statusCode).toBe(404);
    expect(res.json<RestErrorBody>().error.message).toBe("Not Found");
    expect(k8s.createResource).not.toHaveBeenCalled();
  });
});

describe("POST /rest/v1/pipelineruns/{name}/reruns of a Build run: faults of the stores", () => {
  it.each([
    ["the list of the newer run", 503, "listAllResources"],
    ["the list of the build in progress", 500, "listResource"],
  ] as const)(
    "gives the status phrase and creates nothing when %s fails with %i",
    async (_, status, which) => {
      addRuns(buildRun(SOURCE));
      failList("PipelineRun", status, which);

      const res = await rerun();

      expect(res.statusCode).toBe(500);
      expect(res.json<RestErrorBody>().error).toEqual({
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal Server Error",
      });
      expectNoInternalText(res.body);
      expect(res.body).not.toContain("forbidden");
      expect(k8s.createResource).not.toHaveBeenCalled();
      expect(logLinesOf(logLines, res)).not.toEqual([]);
    }
  );

  it("gives 500 and creates nothing when the list of the build in progress is partial", async () => {
    addRuns(buildRun(SOURCE));
    cluster.truncatedKinds.add("PipelineRun");

    const res = await rerun();

    expect(res.statusCode).toBe(500);
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it.each(["unreachable", "faulty"] as const)(
    "creates the Rerun from the live runs when the run history is %s, and logs the fault under the request id",
    async (state) => {
      addRuns(buildRun(SOURCE));
      results.state = state;

      const res = await rerun();

      expectCreated(res);
      expectNoInternalText(res.body);
      expect(logLinesOf(logLines, res)).not.toEqual([]);
    }
  );

  it("refuses for a live newer run when the run history is down", async () => {
    addRuns(
      buildRun(SOURCE),
      buildRun(NEWER, { creationTimestamp: "2026-12-10T11:00:00Z" })
    );
    results.state = "unreachable";

    expectRefused(await rerun(), 409, "rerun_superseded");
  });

  it("creates the Rerun with no log line when the run history is not configured", async () => {
    addRuns(buildRun(SOURCE));
    results.state = "notConfigured";
    records.state = "notConfigured";

    const res = await rerun();

    expectCreated(res);
    expect(logLinesOf(logLines, res)).toEqual([]);
  });

  it("gives 503 archive_unreachable for an archived Source run when the run history is down", async () => {
    records.state = "unreachable";

    expectRefused(await rerun(), 503, "archive_unreachable");
  });
});

describe("POST /rest/v1/pipelineruns/{name}/reruns of a Build run: the refusal in the log", () => {
  it("answers rerun_superseded with the exact message and logs the internal text under the request id", async () => {
    addRuns(
      buildRun(SOURCE),
      buildRun("build-my-app-main-bbbbb", {
        creationTimestamp: "2026-12-10T11:00:00Z",
      })
    );

    const res = await rerun();

    expect(res.statusCode).toBe(409);
    expect(res.json<RestErrorBody>().error).toEqual({
      code: "CONFLICT",
      reason: "rerun_superseded",
      message:
        "A newer Build run of this Branch exists: the PipelineRun build-my-app-main-bbbbb in the namespace edp. " +
        "A Rerun of the PipelineRun build-my-app-main-aaaaa can build an old commit again. " +
        "Start a new build of the Branch, or Rerun the newer PipelineRun.",
    });
    expect(
      logLineOf(
        logLines,
        res,
        "Build run 'build-my-app-main-bbbbb' of Branch 'main' of Project 'my-app' is newer than Source run 'build-my-app-main-aaaaa'"
      )
    ).toBeDefined();
  });
});

const rerunDeploy = (payload: Record<string, unknown> = {}) =>
  rerun(payload, DEPLOY_SOURCE);

const RUN_PAIRS = [
  ["Deploy", "Deploy", deployRun, deployRun],
  ["Deploy", "Clean", deployRun, cleanRun],
  ["Clean", "Deploy", cleanRun, deployRun],
  ["Clean", "Clean", cleanRun, cleanRun],
] as const;

describe("POST /rest/v1/pipelineruns/{name}/reruns of a Deploy run or a Clean run: a run in progress", () => {
  it.each(RUN_PAIRS)(
    "gives 409 deploy_in_progress for a %s Source run and a %s run of the Environment that is running",
    async (_source, _other, makeSource, makeOther) => {
      addRuns(
        makeSource(DEPLOY_SOURCE),
        makeOther("deploy-my-pipe-dev-bbbbb", {
          creationTimestamp: "2026-12-10T09:00:00Z",
          ...RUNNING_RUN,
        })
      );

      const error = expectRefused(
        await rerunDeploy(),
        409,
        "deploy_in_progress"
      );
      expect(error.code).toBe("CONFLICT");
      expect(error.message).toContain("deploy-my-pipe-dev-bbbbb");
    }
  );

  it.each([
    ["running", RUNNING_RUN],
    ["cancelling", CANCELLING_RUN],
    ["with no status yet", NOT_STARTED_RUN],
  ])(
    "gives 409 deploy_in_progress naming another Deploy run of the Environment that is %s",
    async (_, state) => {
      addRuns(
        deployRun(DEPLOY_SOURCE),
        deployRun("deploy-my-pipe-dev-bbbbb", {
          creationTimestamp: "2026-12-10T09:00:00Z",
          ...state,
        })
      );

      const error = expectRefused(
        await rerunDeploy(),
        409,
        "deploy_in_progress"
      );
      expect(error.message).toContain("deploy-my-pipe-dev-bbbbb");
    }
  );

  it.each([
    ["running", RUNNING_RUN],
    ["just created, with no status", NOT_STARTED_RUN],
  ])(
    "gives 409 deploy_in_progress naming a Source run that is %s",
    async (_, state) => {
      addRuns(deployRun(DEPLOY_SOURCE, state));

      const error = expectRefused(
        await rerunDeploy(),
        409,
        "deploy_in_progress"
      );
      expect(error.message).toContain(DEPLOY_SOURCE);
    }
  );

  it("names the run in progress beside a newer ended run", async () => {
    addRuns(
      deployRun(DEPLOY_SOURCE),
      deployRun("deploy-my-pipe-dev-bbbbb", {
        creationTimestamp: "2026-12-10T11:00:00Z",
      }),
      deployRun("deploy-my-pipe-dev-ccccc", {
        creationTimestamp: "2026-12-10T09:00:00Z",
        ...RUNNING_RUN,
      })
    );

    const error = expectRefused(await rerunDeploy(), 409, "deploy_in_progress");
    expect(error.message).toContain("deploy-my-pipe-dev-ccccc");
  });

  it.each([
    ["failed", { type: "Succeeded", status: "False", reason: "Failed" }],
    ["cancelled", { type: "Succeeded", status: "False", reason: "Cancelled" }],
    [
      "timed out",
      { type: "Succeeded", status: "False", reason: "PipelineRunTimeout" },
    ],
  ])(
    "is not stopped by an older Clean run of the Environment that %s and has a completion time",
    async (_, condition) => {
      addRuns(
        deployRun(DEPLOY_SOURCE),
        cleanRun("clean-my-pipe-dev-bbbbb", {
          creationTimestamp: "2026-12-10T09:00:00Z",
          condition,
        })
      );

      expectCreated(await rerunDeploy(), DEPLOY_SOURCE);
    }
  );

  it("answers the Versions of the Source run, and autoDeploy true for a Rerun of an AutoDeploy run", async () => {
    addRuns(
      deployRun(DEPLOY_SOURCE, {
        labels: {
          ...environmentLabels("deploy"),
          "app.edp.epam.com/cdstagedeploy": "my-pipe-dev-x1",
        },
        spec: {
          pipelineRef: { name: DEPLOY_PIPELINE },
          params: [
            {
              name: "APPLICATIONS_PAYLOAD",
              value: '{"my-app":{"imageTag":"1.0.0"}}',
            },
          ],
        },
      })
    );

    const res = await rerunDeploy();

    expectCreated(res, DEPLOY_SOURCE);
    expect(res.json()).toMatchObject({
      pipelineRun: {
        autoDeploy: true,
        versions: [{ project: "my-app", version: "1.0.0", customValues: null }],
      },
    });
  });

  it("is not stopped by an ended run, by a run in progress of another Environment or of another type", async () => {
    addRuns(
      deployRun(DEPLOY_SOURCE),
      deployRun("deploy-my-pipe-dev-bbbbb", {
        creationTimestamp: "2026-12-10T09:00:00Z",
      }),
      deployRun("deploy-my-pipe-test-ccccc", {
        labels: environmentLabels("deploy", { environment: "my-pipe-test" }),
        creationTimestamp: "2026-12-10T09:30:00Z",
        ...RUNNING_RUN,
      }),
      deployRun("deploy-other-pipe-dev-ddddd", {
        labels: environmentLabels("deploy", { deployment: "other-pipe" }),
        creationTimestamp: "2026-12-10T09:30:00Z",
        ...RUNNING_RUN,
      }),
      environmentRun("review-my-pipe-dev-eeeee", "review", {
        creationTimestamp: "2026-12-10T09:30:00Z",
        ...RUNNING_RUN,
      })
    );

    expectCreated(await rerunDeploy(), DEPLOY_SOURCE);
  });
});

describe("POST /rest/v1/pipelineruns/{name}/reruns of a Deploy run or a Clean run: a newer run", () => {
  it.each(RUN_PAIRS)(
    "gives 409 rerun_superseded for a %s Source run and a newer live %s run of the Environment, and names it",
    async (_source, _newer, makeSource, makeNewer) => {
      addRuns(
        makeSource(DEPLOY_SOURCE),
        makeNewer(DEPLOY_NEWER, { creationTimestamp: "2026-12-10T11:00:00Z" })
      );

      const error = expectRefused(await rerunDeploy(), 409, "rerun_superseded");
      expect(error.code).toBe("CONFLICT");
      expect(error.message).toContain(DEPLOY_NEWER);
    }
  );

  it.each(["deploy", "clean"])(
    "gives 409 rerun_superseded for a newer archived %s run of the Environment",
    async (type) => {
      addRuns(deployRun(DEPLOY_SOURCE));
      archiveEnvironmentRun(DEPLOY_NEWER, "2026-12-10T11:00:00Z", { type });

      const error = expectRefused(await rerunDeploy(), 409, "rerun_superseded");
      expect(error.message).toContain(DEPLOY_NEWER);
    }
  );

  it("gives 409 rerun_superseded for an archived Source run and a newer live run", async () => {
    records.archive(deployRun(DEPLOY_SOURCE));
    addRuns(
      deployRun(DEPLOY_NEWER, { creationTimestamp: "2026-12-10T11:00:00Z" })
    );

    expectRefused(await rerunDeploy(), 409, "rerun_superseded");
  });

  it("passes when the other runs are older, equal in time, of another Environment, or of another type", async () => {
    addRuns(
      deployRun(DEPLOY_SOURCE),
      deployRun("deploy-my-pipe-dev-bbbbb", {
        creationTimestamp: "2026-12-10T10:00:00Z",
      }),
      deployRun("deploy-my-pipe-test-ccccc", {
        labels: environmentLabels("deploy", { environment: "my-pipe-test" }),
        creationTimestamp: "2026-12-10T11:00:00Z",
      }),
      deployRun("deploy-other-pipe-dev-ddddd", {
        labels: environmentLabels("deploy", { deployment: "other-pipe" }),
        creationTimestamp: "2026-12-10T11:00:00Z",
      }),
      environmentRun("review-my-pipe-dev-eeeee", "review", {
        creationTimestamp: "2026-12-10T11:00:00Z",
      })
    );
    archiveEnvironmentRun("deploy-my-pipe-test-fffff", "2026-12-10T11:30:00Z", {
      environment: "my-pipe-test",
    });
    archiveEnvironmentRun(
      "deploy-other-pipe-dev-ggggg",
      "2026-12-10T11:30:00Z",
      {
        deployment: "other-pipe",
      }
    );
    archiveEnvironmentRun("review-my-pipe-dev-hhhhh", "2026-12-10T11:30:00Z", {
      type: "review",
    });

    expectCreated(await rerunDeploy(), DEPLOY_SOURCE);
  });

  it("passes for the newest run of the Environment, beside older live and archived runs of it", async () => {
    addRuns(
      deployRun(DEPLOY_SOURCE),
      cleanRun("clean-my-pipe-dev-bbbbb", {
        creationTimestamp: "2026-12-10T09:00:00Z",
      })
    );
    archiveEnvironmentRun("deploy-my-pipe-dev-ccccc", "2026-12-10T08:00:00Z");

    expectCreated(await rerunDeploy(), DEPLOY_SOURCE);
  });

  it("checks a run in progress before a newer run", async () => {
    addRuns(
      deployRun(DEPLOY_SOURCE),
      deployRun(DEPLOY_NEWER, {
        creationTimestamp: "2026-12-10T11:00:00Z",
        ...RUNNING_RUN,
      })
    );

    expectRefused(await rerunDeploy(), 409, "deploy_in_progress");
  });
});

describe("POST /rest/v1/pipelineruns/{name}/reruns of a Deploy run or a Clean run: a run with no guard", () => {
  const UNLABELLED = [
    ["no Deployment label", { deployment: null }],
    ["no Environment label", { environment: null }],
    ["neither label", { deployment: null, environment: null }],
    ["empty labels", { deployment: "", environment: "" }],
  ] as const;

  it.each(
    UNLABELLED.flatMap(([title, labels]) =>
      (["deploy", "clean"] as const).map(
        (type) => [type, title, labels] as const
      )
    )
  )(
    "passes for a %s run with %s, beside a newer run in progress",
    async (type, _, labels) => {
      addRuns(
        environmentRun(DEPLOY_SOURCE, type, {
          labels: environmentLabels(type, labels),
        }),
        deployRun(DEPLOY_NEWER, {
          creationTimestamp: "2026-12-10T11:00:00Z",
          ...RUNNING_RUN,
        })
      );

      expectCreated(await rerunDeploy(), DEPLOY_SOURCE);
      expectNoGuardReads();
    }
  );
});

describe("POST /rest/v1/pipelineruns/{name}/reruns: a run of another type with the Environment labels", () => {
  it.each(["build", "review", "security", "release", "tests", undefined])(
    "passes for a run of the type %s, beside a newer Deploy run in progress",
    async (type) => {
      addRuns(
        environmentRun(DEPLOY_SOURCE, type),
        deployRun(DEPLOY_NEWER, {
          creationTimestamp: "2026-12-10T11:00:00Z",
          ...RUNNING_RUN,
        })
      );

      expectCreated(await rerunDeploy(), DEPLOY_SOURCE);
      expectNoGuardReads();
    }
  );

  it.each([
    ["a name that holds a quote", 'my"pipe'],
    [
      "a name that adds a selector term",
      "my-pipe,app.edp.epam.com/cdstage=other",
    ],
    ["a name that holds a space", "my pipe"],
  ])(
    "passes for an archived Deploy run with %s in a label, with no read of the guard",
    async (_, value) => {
      records.archive(
        deployRun(DEPLOY_SOURCE, {
          labels: environmentLabels("deploy", { deployment: value }),
        })
      );
      addRuns(
        deployRun(DEPLOY_NEWER, {
          creationTimestamp: "2026-12-10T11:00:00Z",
          ...RUNNING_RUN,
        })
      );

      expectCreated(await rerunDeploy(), DEPLOY_SOURCE);
      expectNoGuardReads();
    }
  );
});

describe("POST /rest/v1/pipelineruns/{name}/reruns of a Deploy run or a Clean run: the refusal in the log", () => {
  it("answers deploy_in_progress with the exact message and logs the internal text under the request id", async () => {
    addRuns(
      deployRun(DEPLOY_SOURCE),
      cleanRun("clean-my-pipe-dev-bbbbb", {
        creationTimestamp: "2026-12-10T09:00:00Z",
        ...RUNNING_RUN,
      })
    );

    const res = await rerunDeploy();

    expect(res.statusCode).toBe(409);
    expect(res.json<RestErrorBody>().error).toEqual({
      code: "CONFLICT",
      reason: "deploy_in_progress",
      message:
        "A Deploy run or a Clean run of this Environment is in progress: the PipelineRun clean-my-pipe-dev-bbbbb in the namespace edp. " +
        "Call again after this PipelineRun ends.",
    });
    expect(
      logLineOf(
        logLines,
        res,
        "a Deploy run or a Clean run is already in progress for Environment 'my-pipe-dev' of Deployment 'my-pipe'"
      )
    ).toBeDefined();
  });

  it("answers rerun_superseded with the exact message and logs the internal text under the request id", async () => {
    addRuns(
      deployRun(DEPLOY_SOURCE),
      cleanRun(DEPLOY_NEWER, { creationTimestamp: "2026-12-10T11:00:00Z" })
    );

    const res = await rerunDeploy();

    expect(res.statusCode).toBe(409);
    expect(res.json<RestErrorBody>().error).toEqual({
      code: "CONFLICT",
      reason: "rerun_superseded",
      message:
        "A newer Deploy run or Clean run of this Environment exists: the PipelineRun deploy-my-pipe-dev-zzzzz in the namespace edp. " +
        "A Rerun of the PipelineRun deploy-my-pipe-dev-aaaaa repeats an old request and can undo the newer run. " +
        "Start a new deploy of the Environment, or Rerun the newer PipelineRun.",
    });
    expect(
      logLineOf(
        logLines,
        res,
        "Run 'deploy-my-pipe-dev-zzzzz' of Environment 'my-pipe-dev' of Deployment 'my-pipe' is newer than Source run 'deploy-my-pipe-dev-aaaaa'"
      )
    ).toBeDefined();
  });
});

describe("POST /rest/v1/pipelineruns/{name}/reruns of a Deploy run or a Clean run: the guards and the other answers", () => {
  it.each([
    [
      "a run in progress",
      () => addRuns(deployRun("deploy-my-pipe-dev-bbbbb", RUNNING_RUN)),
    ],
    [
      "a newer run",
      () =>
        addRuns(
          deployRun(DEPLOY_NEWER, { creationTimestamp: "2026-12-10T11:00:00Z" })
        ),
    ],
  ])("a dry run answers the manifest for %s", async (_, arrange) => {
    addRuns(deployRun(DEPLOY_SOURCE));
    arrange();

    const res = await rerunDeploy({ dryRun: true });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ kind: "dryRun" });
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it("gives permission_denied with the verb list when the Caller can read a PipelineRun but not list them", async () => {
    addRuns(deployRun(DEPLOY_SOURCE));
    failList("PipelineRun", 403, "listResource", "listAllResources");

    const error = expectRefused(await rerunDeploy(), 403, "permission_denied");
    expect(error.message).toContain("permission to list PipelineRuns");
  });

  it("needs no right on Projects or Branches", async () => {
    cluster.forbiddenKinds.add("Codebase");
    cluster.forbiddenKinds.add("CodebaseBranch");
    addRuns(deployRun(DEPLOY_SOURCE));

    expectCreated(await rerunDeploy(), DEPLOY_SOURCE);
  });
});

describe("POST /rest/v1/pipelineruns/{name}/reruns of a Deploy run or a Clean run: the newest run in the stores", () => {
  const archivedDeployCopies = (count: number) =>
    archivedCopies(
      count,
      deployRun,
      archiveEnvironmentRun,
      "deploy-my-pipe-dev"
    );

  it("passes for an archived run that has the time of the Source run", async () => {
    addRuns(deployRun(DEPLOY_SOURCE));
    archiveEnvironmentRun("deploy-my-pipe-dev-bbbbb", "2026-12-10T10:00:00Z");

    expectCreated(await rerunDeploy(), DEPLOY_SOURCE);
  });

  it("finds a newer archived run on the second page of the run history", async () => {
    addRuns(deployRun(DEPLOY_SOURCE));
    archivedDeployCopies(PAGE);
    archiveEnvironmentRun(DEPLOY_NEWER, "2026-12-10T11:00:00Z");

    const error = expectRefused(await rerunDeploy(), 409, "rerun_superseded");

    expect(error.message).toContain(DEPLOY_NEWER);
    expect(results.pageSizes.length).toBeGreaterThan(1);
  });

  it("follows the cursor of a read in which each row is dropped", async () => {
    addRuns(deployRun(DEPLOY_SOURCE));
    archivedDeployCopies(MAX_RUN_HISTORY_PAGES * PAGE + PAGE);
    archiveEnvironmentRun(DEPLOY_NEWER, "2026-12-10T11:00:00Z");

    const error = expectRefused(await rerunDeploy(), 409, "rerun_superseded");

    expect(error.message).toContain(DEPLOY_NEWER);
    expect(results.pageSizes.length).toBeGreaterThan(MAX_RUN_HISTORY_PAGES);
  });

  it("gives up with no refusal when the list gives no other run in the reads of the limit, and logs it", async () => {
    addRuns(deployRun(DEPLOY_SOURCE));
    archivedDeployCopies(
      MAX_NEWER_RUN_READS * MAX_RUN_HISTORY_PAGES * PAGE + PAGE
    );

    const res = await rerunDeploy();

    expectCreated(res, DEPLOY_SOURCE);
    expect(logLineOf(logLines, res, "gave up")).toBeDefined();
  });

  it("skips the archived copy of the Source run when it is the newest", async () => {
    records.archive(deployRun(DEPLOY_SOURCE));
    archiveEnvironmentRun(DEPLOY_SOURCE, "2026-12-10T10:30:00Z", {
      creationTimestamp: "2026-12-10T10:00:00Z",
    });

    expectCreated(await rerunDeploy(), DEPLOY_SOURCE);
  });

  it("refuses an archived Source run for a live run created after it, below its archived copy in the list", async () => {
    records.archive(deployRun(DEPLOY_SOURCE));
    archiveEnvironmentRun(DEPLOY_SOURCE, "2026-12-10T10:30:00Z", {
      creationTimestamp: "2026-12-10T10:00:00Z",
    });
    addRuns(
      deployRun(DEPLOY_NEWER, { creationTimestamp: "2026-12-10T10:15:00Z" })
    );

    const error = expectRefused(await rerunDeploy(), 409, "rerun_superseded");

    expect(error.message).toContain(DEPLOY_NEWER);
  });

  it("refuses a second Rerun of the Source run for the first Rerun, while it runs and once it has ended", async () => {
    addRuns(deployRun(DEPLOY_SOURCE));
    const first = await rerunDeploy();
    expectCreated(first, DEPLOY_SOURCE);
    const firstName = first.json<{ pipelineRun: { name: string } }>()
      .pipelineRun.name;
    k8s.createResource.mockClear();

    const running = await rerunDeploy();
    expect(running.json<RestErrorBody>().error).toMatchObject({
      reason: "deploy_in_progress",
      message: expect.stringContaining(firstName),
    });

    cluster.remove("PipelineRun", firstName);
    addRuns(
      deployRun(firstName, { creationTimestamp: "2026-12-10T10:05:00Z" })
    );
    const error = expectRefused(await rerunDeploy(), 409, "rerun_superseded");
    expect(error.message).toContain(firstName);
  });

  it.each(["live", "archived"] as const)(
    "names the newer %s run in full for the longest names",
    async (store) => {
      const deployment = "d".repeat(63);
      const environment = "e".repeat(63);
      const source = "s".repeat(253);
      const newer = "n".repeat(253);
      const labels = environmentLabels("deploy", { deployment, environment });
      addRuns(deployRun(source, { labels }));
      if (store === "live") {
        addRuns(
          deployRun(newer, {
            labels,
            creationTimestamp: "2026-12-10T11:00:00Z",
          })
        );
      } else {
        archiveEnvironmentRun(newer, "2026-12-10T11:00:00Z", {
          deployment,
          environment,
        });
      }

      const res = await rerun({}, source);

      const error = expectRefused(res, 409, "rerun_superseded");
      expect(error.message).toContain(`PipelineRun ${newer} in the namespace`);
      expect(error.message).toContain(source);
    }
  );
});

describe("POST /rest/v1/pipelineruns/{name}/reruns of a Deploy run or a Clean run: faults of the stores", () => {
  it.each([
    ["the list of the newer run", 503, "listAllResources"],
    ["the list of the run in progress", 500, "listResource"],
  ] as const)(
    "gives the status phrase and creates nothing when %s fails with %i",
    async (_, status, which) => {
      addRuns(deployRun(DEPLOY_SOURCE));
      failList("PipelineRun", status, which);

      const res = await rerunDeploy();

      expect(res.statusCode).toBe(500);
      expect(res.json<RestErrorBody>().error).toEqual({
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal Server Error",
      });
      expectNoInternalText(res.body);
      expect(res.body).not.toContain("forbidden");
      expect(k8s.createResource).not.toHaveBeenCalled();
      expect(logLinesOf(logLines, res)).not.toEqual([]);
    }
  );

  it("gives 500 and creates nothing when the list of the run in progress is partial", async () => {
    addRuns(deployRun(DEPLOY_SOURCE));
    cluster.truncatedKinds.add("PipelineRun");

    const res = await rerunDeploy();

    expect(res.statusCode).toBe(500);
    expect(k8s.createResource).not.toHaveBeenCalled();
  });

  it.each(["unreachable", "faulty"] as const)(
    "creates the Rerun from the live runs when the run history is %s, and logs the fault under the request id",
    async (state) => {
      addRuns(deployRun(DEPLOY_SOURCE));
      results.state = state;

      const res = await rerunDeploy();

      expectCreated(res, DEPLOY_SOURCE);
      expectNoInternalText(res.body);
      expect(logLinesOf(logLines, res)).not.toEqual([]);
    }
  );

  it("refuses for a live newer run when the run history is down", async () => {
    addRuns(
      deployRun(DEPLOY_SOURCE),
      deployRun(DEPLOY_NEWER, { creationTimestamp: "2026-12-10T11:00:00Z" })
    );
    results.state = "unreachable";

    expectRefused(await rerunDeploy(), 409, "rerun_superseded");
  });

  it("creates the Rerun with no log line when the run history is not configured", async () => {
    addRuns(deployRun(DEPLOY_SOURCE));
    results.state = "notConfigured";
    records.state = "notConfigured";

    const res = await rerunDeploy();

    expectCreated(res, DEPLOY_SOURCE);
    expect(logLinesOf(logLines, res)).toEqual([]);
  });

  it("gives 503 archive_unreachable for an archived Source run when the run history is down", async () => {
    records.state = "unreachable";

    expectRefused(await rerunDeploy(), 503, "archive_unreachable");
  });
});
