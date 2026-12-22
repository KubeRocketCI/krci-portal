import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { createResultAnnotations } from "@my-project/shared";
import {
  FakeCluster,
  FakeRunHistory,
  fetchRepositoryTaskRun,
  INTERNAL_TEXTS,
  type Json,
  type RunFixture,
} from "./__fixtures__/pipelineRunStores.js";
import {
  createRestTestApp,
  expectInvalidInput,
  logLineOf,
  type RestErrorBody,
} from "./__fixtures__/restTestApp.js";

const k8s = vi.hoisted(() => ({
  KubeConfig: {},
  getResource: vi.fn(),
  listResource: vi.fn(),
  patchResource: vi.fn(),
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

const SHA = "0123456789abcdef0123456789abcdef01234567";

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
  cluster = new FakeCluster(k8s);
  cluster.install();
  history = new FakeRunHistory();
  runHistoryPort.clientOf = (namespace) => history.client(namespace);

  ({ app, logLines } = await createRestTestApp("warn"));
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
            containerID: "containerd://clone",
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
            containerID: "containerd://compile",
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
    expect(res.body).toBe(
      JSON.stringify({
        name: "review-my-app-x7k2p",
        namespace: "team-a",
        project: "my-app",
        branch: "main",
        sourceBranch: "feature/login",
        changeNumber: "42",
        changeUrl: "https://git.example.com/team/my-app/-/merge_requests/42",
        author: "jdoe",
        type: "review",
        pipeline: "gitlab-npm-react-app-review",
        deployment: null,
        environment: null,
        status: "Running",
        message:
          "Tasks Completed: 1 (Failed: 0, Cancelled 0), Incomplete: 1, Skipped: 0",
        startTime: "2026-12-10T10:00:05Z",
        completionTime: null,
        commitSha: SHA,
        gitTag: null,
        rerunOf: null,
        autoDeploy: false,
        versions: null,
        origin: "live",
        portalUrl:
          "http://localhost:8000/c/main/cicd/pipelineruns/team-a/review-my-app-x7k2p",
        results: [],
        tasks: [
          {
            name: "fetch-repository",
            status: "Succeeded",
            message: null,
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
            message: null,
            startTime: "2026-12-10T10:00:21Z",
            completionTime: null,
            retries: 0,
            steps: [
              {
                name: "compile",
                status: "Running",
                exitCode: null,
                startTime: null,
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
      })
    );
  });

  it("gives the time at which a Step starts to work, not its container start", async () => {
    const containerStart = "2026-12-10T10:00:25Z";
    const install = {
      name: "install",
      terminated: {
        exitCode: 0,
        reason: "Completed",
        containerID: "containerd://install",
        startedAt: "2026-12-10T10:00:26Z",
        finishedAt: "2026-12-10T10:01:00Z",
      },
    };
    const stopped = (name: string) => ({
      name,
      imageID: "docker.io/library/node@sha256:abc123",
      terminated: {
        exitCode: 1,
        reason: "TaskRunCancelled",
        startedAt: containerStart,
        finishedAt: "2026-12-10T10:02:00Z",
      },
    });
    cluster.add({
      ...REVIEW_RUN_IN_PROGRESS,
      namespace: "edp",
      taskRuns: [
        {
          name: "review-my-app-x7k2p-build",
          pipelineTask: "build",
          steps: [
            install,
            { name: "compile", running: { startedAt: containerStart } },
            { name: "push", running: { startedAt: containerStart } },
          ],
        },
        {
          name: "review-my-app-x7k2p-test",
          pipelineTask: "test",
          steps: [install, stopped("unit"), stopped("report")],
        },
      ],
    });

    const res = await read("review-my-app-x7k2p");

    const { tasks } = res.json<{
      tasks: { steps: { name: string; startTime: string | null }[] }[];
    }>();
    expect(
      tasks.map(({ steps }) =>
        steps.map(({ name, startTime }) => [name, startTime])
      )
    ).toEqual([
      [
        ["install", "2026-12-10T10:00:26Z"],
        ["compile", "2026-12-10T10:01:00Z"],
        ["push", null],
      ],
      [
        ["install", "2026-12-10T10:00:26Z"],
        ["unit", "2026-12-10T10:01:00Z"],
        ["report", null],
      ],
    ]);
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
    const [live, archived] = await readOnEachStore(PORTAL_BUILD);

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
      sourceBranch: null,
      gitTag: "my-app-0.1.0-SNAPSHOT.7",
      commitSha: null,
      changeNumber: null,
      changeUrl: null,
      author: null,
      deployment: null,
      environment: null,
      completionTime: "2026-12-10T09:03:00Z",
      results: [
        { name: "VCS_TAG", value: "my-app-0.1.0-SNAPSHOT.7" },
        { name: "IMAGE_TAGS", value: '["0.1.0-SNAPSHOT.7","latest"]' },
      ],
    });
  });

  async function readOnEachStore(
    run: RunFixture,
    query = ""
  ): Promise<[Json, Json]> {
    const readWithOrigin = async () => [
      (await read(run.name, query)).json<Json>(),
      (await read(run.name)).json<Json>().origin,
    ];
    cluster.add(run);
    const [live, liveOrigin] = await readWithOrigin();
    cluster = new FakeCluster(k8s);
    cluster.install();
    history.archive(run);
    const [archived, archivedOrigin] = await readWithOrigin();
    expect([liveOrigin, archivedOrigin]).toEqual(["live", "archived"]);
    return [live as Json, archived as Json];
  }

  it("returns the immediate Source run of a live and an archived Rerun", async () => {
    const sourceName = "r-build-my-app-main-q8w4e";
    const stores = await readOnEachStore({
      ...PORTAL_BUILD,
      name: `${sourceName}-a2b3`,
      labels: {
        ...PORTAL_BUILD.labels,
        "dashboard.tekton.dev/rerunOf": sourceName,
      },
    });

    expect(stores.map((run) => run.rerunOf)).toEqual([sourceName, sourceName]);
  });

  it("gives a Review run its target branch in branch and the branch of the change in sourceBranch, live and archived", async () => {
    const stores = await readOnEachStore({
      ...FAILED_REVIEW,
      git: {
        ...FAILED_REVIEW.git,
        "app.edp.epam.com/git-branch": "feature-x",
      },
    });

    for (const run of stores) {
      expect(run).toMatchObject({ branch: "main", sourceBranch: "feature-x" });
    }
  });

  it("gives a Build run from a merge the branch of its change in sourceBranch", async () => {
    const stores = await readOnEachStore({
      ...PORTAL_BUILD,
      git: {
        "app.edp.epam.com/git-commit-sha": SHA,
        "app.edp.epam.com/git-branch": "feature-x",
        "app.edp.epam.com/git-target-branch": "main",
        "app.edp.epam.com/git-change-number": "42",
      },
    });

    for (const run of stores) {
      expect(run).toMatchObject({
        type: "build",
        branch: "main",
        sourceBranch: "feature-x",
        changeNumber: "42",
      });
    }
  });

  it("gives a deploy run its deployment and its Environment name, live and archived", async () => {
    const stores = await readOnEachStore({
      ...PORTAL_BUILD,
      name: "deploy-demo-dev-k3j9s",
      labels: {
        "app.edp.epam.com/pipelinetype": "deploy",
        "app.edp.epam.com/cdpipeline": "demo",
        "app.edp.epam.com/cdstage": "demo-dev",
      },
      git: undefined,
    });

    for (const run of stores) {
      expect(run).toMatchObject({
        type: "deploy",
        deployment: "demo",
        environment: "dev",
        sourceBranch: null,
      });
    }
  });

  describe("autoDeploy and versions", () => {
    const DEPLOY_LABELS = {
      "app.edp.epam.com/pipelinetype": "deploy",
      "app.edp.epam.com/cdpipeline": "demo",
      "app.edp.epam.com/cdstage": "demo-dev",
    };

    function deployRun(
      payload: string | undefined,
      labels: Record<string, string> = {}
    ): RunFixture {
      return {
        ...PORTAL_BUILD,
        name: "deploy-demo-dev-k3j9s",
        labels: { ...DEPLOY_LABELS, ...labels },
        git: undefined,
        spec: {
          pipelineRef: { name: "deploy" },
          params: [
            { name: "CDPIPELINE", value: "demo" },
            ...(payload === undefined
              ? []
              : [{ name: "APPLICATIONS_PAYLOAD", value: payload }]),
          ],
        },
      };
    }

    const MANUAL_PAYLOAD = JSON.stringify({
      "zeta-app": { imageTag: "2.0.0", customValues: true },
      "alpha-app": {
        imageTag: "1.4.2",
        customValues: false,
        imageDigest: "sha256:0123",
      },
    });

    it("gives a manual Deploy run the requested Versions sorted by Project", async () => {
      const stores = await readOnEachStore(deployRun(MANUAL_PAYLOAD));

      for (const run of stores) {
        expect(run).toMatchObject({
          autoDeploy: false,
          versions: [
            { project: "alpha-app", version: "1.4.2", customValues: false },
            { project: "zeta-app", version: "2.0.0", customValues: true },
          ],
        });
      }
    });

    it("gives an AutoDeploy run autoDeploy true and customValues null", async () => {
      const stores = await readOnEachStore(
        deployRun(
          JSON.stringify({
            "alpha-app": { imageTag: "1.4.3", imageDigest: "sha256:4567" },
          }),
          { "app.edp.epam.com/cdstagedeploy": "demo-dev-x1" }
        )
      );

      for (const run of stores) {
        expect(run).toMatchObject({
          autoDeploy: true,
          versions: [
            { project: "alpha-app", version: "1.4.3", customValues: null },
          ],
        });
      }
    });

    it("gives a Build run autoDeploy false and no Versions", async () => {
      const stores = await readOnEachStore(PORTAL_BUILD);

      for (const run of stores) {
        expect(run).toMatchObject({ autoDeploy: false, versions: null });
      }
    });

    it("gives a Clean run no Versions, also with a payload", async () => {
      const stores = await readOnEachStore({
        ...deployRun(MANUAL_PAYLOAD),
        name: "clean-demo-dev-k3j9s",
        labels: { ...DEPLOY_LABELS, "app.edp.epam.com/pipelinetype": "clean" },
      });

      for (const run of stores) {
        expect(run).toMatchObject({ type: "clean", versions: null });
      }
    });

    it.each([
      ["no APPLICATIONS_PAYLOAD param", undefined],
      ["an empty payload", ""],
      ["text that is not JSON", "{not json"],
      ["a JSON array", '[{"imageTag":"1.0.0"}]'],
      ["a JSON string", '"alpha-app"'],
      ["JSON null", "null"],
      ["an entry that is not an object", '{"alpha-app":"1.0.0"}'],
      ["an entry with no imageTag", '{"alpha-app":{"customValues":true}}'],
      ["an imageTag that is not text", '{"alpha-app":{"imageTag":1}}'],
    ])(
      "gives a Deploy run with %s no Versions and keeps the rest of the object",
      async (_, payload) => {
        const stores = await readOnEachStore(deployRun(payload));

        for (const run of stores) {
          expect(run).toMatchObject({
            type: "deploy",
            deployment: "demo",
            autoDeploy: false,
            versions: null,
          });
        }
      }
    );

    it("gives a Deploy run with an empty payload object an empty list of Versions", async () => {
      const stores = await readOnEachStore(deployRun("{}"));

      for (const run of stores) {
        expect(run).toMatchObject({ versions: [] });
      }
    });

    it("reads a payload of many Projects", async () => {
      const PROJECTS = 500;
      const payload = JSON.stringify(
        Object.fromEntries(
          Array.from({ length: PROJECTS }, (_, i) => [
            `app-${String(i).padStart(3, "0")}`,
            { imageTag: `1.0.${i}`, customValues: false },
          ])
        )
      );

      const [live] = await readOnEachStore(deployRun(payload));

      expect(live.versions).toHaveLength(PROJECTS);
      expect((live.versions as { project: string }[])[0].project).toBe(
        "app-000"
      );
    });
  });

  describe("gitTag and commitSha", () => {
    const TAG = "my-app-0.1.0-SNAPSHOT.7";
    const OTHER_SHA = "fedcba9876543210fedcba9876543210fedcba98";

    const fetchRepository = (commit: unknown, pipelineTask?: string) =>
      fetchRepositoryTaskRun(PORTAL_BUILD.name, commit, pipelineTask);

    function portalBuild(
      commit: unknown,
      overrides: Partial<RunFixture> = {}
    ): RunFixture {
      return {
        ...PORTAL_BUILD,
        git: { ...createResultAnnotations("main", "team/my-app") },
        taskRuns: [fetchRepository(commit), ...(PORTAL_BUILD.taskRuns ?? [])],
        ...overrides,
      };
    }

    it("gives a Build run that the Portal started the Git tag and the commit that fetch-repository cloned, live and archived", async () => {
      const stores = await readOnEachStore(portalBuild(SHA));

      for (const run of stores) {
        expect(run).toMatchObject({
          type: "build",
          status: "Succeeded",
          gitTag: TAG,
          commitSha: SHA,
        });
      }
    });

    it("keeps the SHA of the result annotation when fetch-repository cloned another commit", async () => {
      const stores = await readOnEachStore(
        portalBuild(OTHER_SHA, {
          git: { ...PORTAL_BUILD.git, "app.edp.epam.com/git-commit-sha": SHA },
        })
      );

      for (const run of stores) {
        expect(run).toMatchObject({ commitSha: SHA });
      }
    });

    it("takes the fetch-repository commit when the annotation holds a branch name", async () => {
      const stores = await readOnEachStore(
        portalBuild(SHA, {
          git: {
            ...PORTAL_BUILD.git,
            "app.edp.epam.com/git-commit-sha": "main",
          },
        })
      );

      for (const run of stores) {
        expect(run).toMatchObject({ commitSha: SHA });
      }
    });

    it("lowercases the fetch-repository commit", async () => {
      const stores = await readOnEachStore(portalBuild(SHA.toUpperCase()));

      for (const run of stores) {
        expect(run).toMatchObject({ commitSha: SHA });
      }
    });

    it.each([
      ["an empty commit", ""],
      ["a short commit", "0123456"],
      ["a commit with non-hexadecimal characters", `${SHA.slice(0, 39)}g`],
      ["a commit that is not text", 123],
    ])("gives commitSha null for %s", async (_, commit) => {
      const stores = await readOnEachStore(portalBuild(commit));

      for (const run of stores) {
        expect(run).toMatchObject({ commitSha: null, gitTag: TAG });
      }
    });

    it("gives commitSha null when the run has no fetch-repository Task", async () => {
      const stores = await readOnEachStore(
        portalBuild(SHA, { taskRuns: PORTAL_BUILD.taskRuns })
      );

      for (const run of stores) {
        expect(run).toMatchObject({ commitSha: null });
      }
    });

    it("gives commitSha null when fetch-repository has no commit result yet", async () => {
      const stores = await readOnEachStore(
        portalBuild(SHA, {
          taskRuns: [
            {
              name: "build-my-app-main-q8w4e-fetch-repository",
              pipelineTask: "fetch-repository",
              condition: {
                type: "Succeeded",
                status: "Unknown",
                reason: "Running",
              },
              startTime: "2026-12-10T09:00:01Z",
            },
          ],
        })
      );

      for (const run of stores) {
        expect(run).toMatchObject({ commitSha: null });
      }
    });

    it("matches the Task by its pipeline task name, not by the TaskRun name", async () => {
      const renamedTaskRun = await readOnEachStore(
        portalBuild(SHA, {
          taskRuns: [
            {
              ...fetchRepository(SHA),
              name: "build-my-app-main-q8w4e-clone-step-1",
            },
          ],
        })
      );
      const otherTask = await readOnEachStore(
        portalBuild(SHA, {
          name: "build-my-app-main-other",
          taskRuns: [fetchRepository(SHA, "fetch-repository-2")],
        })
      );

      expect(renamedTaskRun.map((run) => run.commitSha)).toEqual([SHA, SHA]);
      expect(otherTask.map((run) => run.commitSha)).toEqual([null, null]);
    });

    it("gives a Build run in progress the commit that fetch-repository has cloned and no Git tag", async () => {
      cluster.add(
        portalBuild(SHA, {
          condition: {
            type: "Succeeded",
            status: "Unknown",
            reason: "Running",
          },
          completionTime: undefined,
          results: undefined,
        })
      );

      const res = await read("build-my-app-main-q8w4e");

      expect(res.json()).toMatchObject({
        status: "Running",
        commitSha: SHA,
        gitTag: null,
      });
    });

    it("keeps the Git tag of a failed Build run that ran get-version", async () => {
      const stores = await readOnEachStore(
        portalBuild(SHA, {
          condition: { type: "Succeeded", status: "False", reason: "Failed" },
        })
      );

      for (const run of stores) {
        expect(run).toMatchObject({ status: "Failed", gitTag: TAG });
      }
    });

    it.each([
      ["no results", undefined],
      ["no VCS_TAG result", [{ name: "IMAGE_TAGS", value: ["1.0.0"] }]],
      ["an empty VCS_TAG", [{ name: "VCS_TAG", value: "" }]],
      ["a blank VCS_TAG", [{ name: "VCS_TAG", value: "  " }]],
      ["a VCS_TAG that is not text", [{ name: "VCS_TAG", value: ["a", "b"] }]],
    ])("gives gitTag null for a Build run with %s", async (_, results) => {
      const stores = await readOnEachStore(portalBuild(SHA, { results }));

      for (const run of stores) {
        expect(run).toMatchObject({ gitTag: null, commitSha: SHA });
      }
    });

    it("trims the Git tag", async () => {
      const stores = await readOnEachStore(
        portalBuild(SHA, { results: [{ name: "VCS_TAG", value: ` ${TAG}\n` }] })
      );

      for (const run of stores) {
        expect(run).toMatchObject({ gitTag: TAG });
      }
    });

    it("gives a Review run gitTag null, also when it records a VCS_TAG", async () => {
      const stores = await readOnEachStore({
        ...FAILED_REVIEW,
        results: [{ name: "VCS_TAG", value: TAG }],
        taskRuns: [fetchRepository(OTHER_SHA)],
      });

      for (const run of stores) {
        expect(run).toMatchObject({
          type: "review",
          gitTag: null,
          commitSha: SHA,
        });
      }
    });

    it("gives a Review run with no SHA in the annotation no commit from fetch-repository", async () => {
      const stores = await readOnEachStore({
        ...FAILED_REVIEW,
        git: { ...FAILED_REVIEW.git, "app.edp.epam.com/git-commit-sha": "" },
        taskRuns: [fetchRepository(OTHER_SHA)],
      });

      for (const run of stores) {
        expect(run).toMatchObject({ commitSha: null });
      }
    });
  });

  it.each([
    ["FETCH_HEAD as the Git branch of a Review run", "review", "FETCH_HEAD"],
    ["the target branch as the Git branch of a Build run", "build", "main"],
  ])(
    "gives sourceBranch null for a Gerrit change, which has %s, live and archived",
    async (_, type, gitBranch) => {
      const stores = await readOnEachStore({
        ...PORTAL_BUILD,
        labels: {
          "app.edp.epam.com/codebase": "my-app",
          "app.edp.epam.com/pipelinetype": type,
        },
        git: {
          "app.edp.epam.com/git-branch": gitBranch,
          "app.edp.epam.com/git-target-branch": "main",
          "app.edp.epam.com/git-change-number": "42",
          "app.edp.epam.com/git-patchset-number": "3",
        },
      });

      for (const run of stores) {
        expect(run).toMatchObject({
          branch: "main",
          sourceBranch: null,
          changeNumber: "42",
        });
      }
    }
  );

  it.each([
    ["demo", "demo-app-dev", "app-dev"],
    ["demo-app", "demo-app-dev", "dev"],
  ])(
    "takes the Environment name of deployment %s from the label %s: %s",
    async (deployment, label, environment) => {
      cluster.add({
        ...PORTAL_BUILD,
        labels: {
          "app.edp.epam.com/cdpipeline": deployment,
          "app.edp.epam.com/cdstage": label,
        },
      });

      const res = await read(PORTAL_BUILD.name);

      expect(res.json()).toMatchObject({ deployment, environment });
    }
  );

  it.each([
    ["no deployment label", { "app.edp.epam.com/cdstage": "demo-dev" }, null],
    [
      "an Environment label of another deployment",
      {
        "app.edp.epam.com/cdpipeline": "demo",
        "app.edp.epam.com/cdstage": "shop-dev",
      },
      "demo",
    ],
    [
      "an Environment label with no Environment name",
      {
        "app.edp.epam.com/cdpipeline": "demo",
        "app.edp.epam.com/cdstage": "demo-",
      },
      "demo",
    ],
  ])(
    "gives environment null for a run with %s",
    async (_, labels, deployment) => {
      cluster.add({ ...PORTAL_BUILD, labels });

      const res = await read(PORTAL_BUILD.name);

      expect(res.json()).toMatchObject({ deployment, environment: null });
    }
  );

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

    it("gives the condition message of a Task that failed with no failed Step, live and archived", async () => {
      // Tekton v1.6 gives each Step of a pod that it cannot create no state.
      const message =
        'failed to create task run pod "review-my-app-f4il1-test": translating TaskSpec to Pod: ' +
        'serviceaccounts "tekton" not found. Maybe invalid TaskSpec';
      const stores = await readOnEachStore({
        ...FAILED_REVIEW,
        taskRuns: [
          {
            name: "review-my-app-f4il1-test",
            pipelineTask: "test",
            condition: {
              type: "Succeeded",
              status: "False",
              reason: "PodCreationFailed",
              message,
            },
            completionTime: "2026-12-10T11:04:00Z",
            steps: [{ name: "unit", provenance: {} }],
          },
        ],
      });

      for (const run of stores) {
        expect(run).toMatchObject({
          status: "Failed",
          tasks: [
            {
              name: "test",
              status: "Failed",
              message,
              steps: [{ name: "unit", status: "Unknown", exitCode: null }],
            },
          ],
          failureCause: { task: "test", step: null, excerpt: null },
        });
      }
    });

    it("gives the condition message of a Task that waits for its image", async () => {
      const message =
        'build step "step-unit" is pending with reason "failed to pull and unpack image"';
      cluster.add({
        ...REVIEW_RUN_IN_PROGRESS,
        namespace: "edp",
        taskRuns: [
          {
            name: "review-my-app-x7k2p-test",
            pipelineTask: "test",
            condition: {
              type: "Succeeded",
              status: "Unknown",
              reason: "PullImageFailed",
              message,
            },
            steps: [{ name: "unit", waiting: { reason: "ErrImagePull" } }],
          },
        ],
      });

      const res = await read("review-my-app-x7k2p");

      expect(res.json()).toMatchObject({
        status: "Running",
        tasks: [{ name: "test", message }],
        failureCause: null,
      });
    });

    it.each([
      ["no condition", undefined, null],
      [
        "an empty condition message",
        { type: "Succeeded", status: "True", message: "" },
        null,
      ],
      [
        "the Tekton message of a Task that passed",
        {
          type: "Succeeded",
          status: "True",
          reason: "Succeeded",
          message: "All Steps have completed executing",
        },
        "All Steps have completed executing",
      ],
    ])("gives a Task with %s the message %s", async (_, condition, message) => {
      cluster.add({
        ...FAILED_REVIEW,
        taskRuns: [
          {
            name: "review-my-app-f4il1-test",
            pipelineTask: "test",
            condition,
          },
        ],
      });

      const res = await read("review-my-app-f4il1");

      expect(res.json<{ tasks: Json[] }>().tasks).toEqual([
        expect.objectContaining({ name: "test", message }),
      ]);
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

  describe("view", () => {
    const BASIC_KEYS = [
      "name",
      "namespace",
      "project",
      "branch",
      "changeNumber",
      "type",
      "deployment",
      "environment",
      "status",
      "message",
      "startTime",
      "completionTime",
      "commitSha",
      "gitTag",
      "rerunOf",
      "portalUrl",
      "failureCause",
    ];

    function pick(run: Json, keys: string[]): Json {
      return Object.fromEntries(keys.map((key) => [key, run[key]]));
    }

    it("gives the same bytes with no view and with view full", async () => {
      cluster.add(REVIEW_RUN_IN_PROGRESS);
      history.archive(FAILED_REVIEW);

      for (const [name, query] of [
        ["review-my-app-x7k2p", "?namespace=team-a"],
        ["review-my-app-f4il1", ""],
      ]) {
        const byDefault = await read(name, query);
        const full = await read(name, `${query}${query ? "&" : "?"}view=full`);

        expect(full.statusCode).toBe(200);
        expect(full.body).toBe(byDefault.body);
      }
    });

    const PORTAL_BUILD_WITH_CLONE: RunFixture = {
      ...PORTAL_BUILD,
      taskRuns: [
        ...(PORTAL_BUILD.taskRuns ?? []),
        fetchRepositoryTaskRun(PORTAL_BUILD.name, SHA),
      ],
    };

    function taskRunSelectors(): unknown[] {
      return k8s.listResource.mock.calls.map(([, , selector]) => selector);
    }

    it("gives a succeeded Build run its identity, status, Git facts and link, with no Tasks and no results", async () => {
      cluster.add(PORTAL_BUILD_WITH_CLONE);

      const res = await read("build-my-app-main-q8w4e", "?view=basic");

      expect(res.statusCode).toBe(200);
      expect(res.json()).toStrictEqual({
        name: "build-my-app-main-q8w4e",
        namespace: "edp",
        project: "my-app",
        branch: "main",
        changeNumber: null,
        type: "build",
        deployment: null,
        environment: null,
        status: "Succeeded",
        message: "Tasks Completed: 1 (Failed: 0, Cancelled 0), Skipped: 0",
        startTime: "2026-12-10T09:00:01Z",
        completionTime: "2026-12-10T09:03:00Z",
        commitSha: SHA,
        gitTag: "my-app-0.1.0-SNAPSHOT.7",
        rerunOf: null,
        portalUrl:
          "http://localhost:8000/c/main/cicd/pipelineruns/edp/build-my-app-main-q8w4e",
        failureCause: null,
      });
    });

    it("gives a failed run its failure cause, live and archived", async () => {
      const [live, archived] = await readOnEachStore(
        FAILED_REVIEW,
        "?view=basic"
      );

      expect(live).toMatchObject({
        status: "Failed",
        failureCause: { task: "test", step: "unit", excerpt: null },
      });
      expect(archived).toMatchObject({
        status: "Failed",
        failureCause: { task: "test", step: "unit" },
      });
      expect(
        (archived.failureCause as { excerpt: string }).excerpt
          .split("\n")
          .at(-1)
      ).toBe("npm ERR! Test failed.");
    });

    it("gives the immediate Source run of a live and an archived Rerun", async () => {
      const sourceName = "r-build-my-app-main-q8w4e";
      const stores = await readOnEachStore(
        {
          ...PORTAL_BUILD,
          name: `${sourceName}-a2b3`,
          labels: {
            ...PORTAL_BUILD.labels,
            "dashboard.tekton.dev/rerunOf": sourceName,
          },
        },
        "?view=basic"
      );

      expect(stores.map((run) => run.rerunOf)).toEqual([
        sourceName,
        sourceName,
      ]);
    });

    it("lists no TaskRun for a live run that is not a Build run and did not fail", async () => {
      cluster.add(REVIEW_RUN_IN_PROGRESS);

      const res = await read(
        "review-my-app-x7k2p",
        "?namespace=team-a&view=basic"
      );

      expect(res.statusCode).toBe(200);
      expect(taskRunSelectors()).toEqual([]);
    });

    it("lists only the fetch-repository TaskRun of a live Build run with no commit SHA in the annotation", async () => {
      cluster.add(PORTAL_BUILD_WITH_CLONE);

      const res = await read("build-my-app-main-q8w4e", "?view=basic");

      expect(res.json()).toMatchObject({ commitSha: SHA });
      expect(taskRunSelectors()).toEqual([
        "tekton.dev/pipelineRun=build-my-app-main-q8w4e,tekton.dev/pipelineTask=fetch-repository",
      ]);
    });

    it("gives commitSha null for a fetch-repository TaskRun of a deleted run with the same name", async () => {
      cluster.add({
        ...PORTAL_BUILD,
        taskRuns: [
          {
            ...fetchRepositoryTaskRun(PORTAL_BUILD.name, SHA),
            ownerUid: "uid-of-a-deleted-run",
          },
        ],
      });

      const res = await read("build-my-app-main-q8w4e", "?view=basic");

      expect(res.json()).toMatchObject({ commitSha: null });
    });

    it("answers a live run that is not a Build run and did not fail when the Caller cannot list TaskRuns", async () => {
      cluster.add(REVIEW_RUN_IN_PROGRESS);
      cluster.taskRunListStatus = 403;

      const res = await read(
        "review-my-app-x7k2p",
        "?namespace=team-a&view=basic"
      );

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ status: "Running" });
    });

    it.each([
      [
        "a live Build run with no commit SHA in the annotation",
        PORTAL_BUILD_WITH_CLONE,
      ],
      ["a failed live run", FAILED_REVIEW],
    ])(
      "gives 403 permission_denied that names TaskRuns for %s when the Caller cannot list TaskRuns",
      async (_, run) => {
        cluster.add(run);
        cluster.taskRunListStatus = 403;

        const res = await read(run.name, "?view=basic");

        expect(res.statusCode).toBe(403);
        expect(res.json<RestErrorBody>().error).toMatchObject({
          reason: "permission_denied",
          message: expect.stringContaining(
            "list TaskRuns in the namespace edp"
          ),
        });
      }
    );

    it.each([
      ["a live run in progress", REVIEW_RUN_IN_PROGRESS, "live"],
      ["a succeeded Build run", PORTAL_BUILD, "live"],
      ["a Build run with a clone result", PORTAL_BUILD_WITH_CLONE, "live"],
      ["a succeeded Build run", PORTAL_BUILD, "archived"],
      ["a failed run", FAILED_REVIEW, "live"],
      ["a failed run", FAILED_REVIEW, "archived"],
    ] as const)(
      "gives %s (%s) the fields of the full read that basic lists, and no other",
      async (_, run, store) => {
        if (store === "live") cluster.add(run);
        else history.archive(run);
        const query = `?namespace=${run.namespace ?? "edp"}`;

        const full = (await read(run.name, query)).json<Json>();
        const basic = (
          await read(run.name, `${query}&view=basic`)
        ).json<Json>();

        expect(basic).toStrictEqual(pick(full, BASIC_KEYS));
      }
    );

    it("gives 500, not the basic fields, when the full answer fails the full schema", async () => {
      cluster.add({
        ...PORTAL_BUILD,
        taskRuns: [
          {
            ...PORTAL_BUILD.taskRuns![0],
            steps: [{ name: "compile", terminated: { exitCode: 1.5 } }],
          },
        ],
      });

      const full = await read("build-my-app-main-q8w4e");
      const basic = await read("build-my-app-main-q8w4e", "?view=basic");

      expect(full.statusCode).toBe(500);
      expect(full.json<RestErrorBody>().error).toEqual({
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal Server Error",
      });
      expect(basic.statusCode).toBe(200);
    });

    it("gives a Build run just after its create, with no status, as Pending with empty fields", async () => {
      const name = "build-my-app-main-n3w1x";
      cluster.add({
        ...PORTAL_BUILD,
        name,
        condition: undefined,
        startTime: undefined,
        completionTime: undefined,
        results: undefined,
        taskRuns: [],
      });

      const full = (await read(name)).json<Json>();
      const basic = (await read(name, "?view=basic")).json<Json>();

      expect(basic).toMatchObject({
        status: "Pending",
        message: null,
        startTime: null,
        completionTime: null,
        commitSha: null,
        gitTag: null,
        failureCause: null,
      });
      expect(basic).toStrictEqual(pick(full, BASIC_KEYS));
    });

    it.each([
      [
        "the run history is not configured",
        () => {
          history.state = "notConfigured";
        },
      ],
      [
        "the run history does not answer",
        () => {
          history.state = "unreachable";
        },
      ],
      [
        "the log of an archived failed run cannot be read",
        () => {
          history.archive(FAILED_REVIEW);
          history.logsUnreachable = true;
        },
      ],
    ])("gives the error of the full read when %s", async (_, arrange) => {
      arrange();

      const full = await read("review-my-app-f4il1");
      const basic = await read("review-my-app-f4il1", "?view=basic");

      expect(full.statusCode).toBeGreaterThanOrEqual(400);
      expect(basic.statusCode).toBe(full.statusCode);
      expect(basic.json()).toStrictEqual(full.json());
    });

    it("logs the cause of archive_unreachable under the request id of a basic read", async () => {
      history.state = "unreachable";

      const res = await read("review-my-app-f4il1", "?view=basic");

      expect(logLineOf(logLines, res, "ECONNREFUSED")).toBeDefined();
    });

    it("gives the live copy of an ended Build run when the run history does not answer, and logs the fault", async () => {
      cluster.add({
        ...PORTAL_BUILD_WITH_CLONE,
        stored: { resultUid: randomUUID(), recordUid: randomUUID() },
      });
      history.state = "unreachable";

      const res = await read("build-my-app-main-q8w4e", "?view=basic");

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ status: "Succeeded", commitSha: SHA });
      expect(logLineOf(logLines, res, "failed; live copy used")).toBeDefined();
    });

    it("gives the full read for an empty view", async () => {
      cluster.add(PORTAL_BUILD);

      const byDefault = await read("build-my-app-main-q8w4e");
      const empty = await read("build-my-app-main-q8w4e", "?view=");

      expect(empty.statusCode).toBe(200);
      expect(empty.body).toBe(byDefault.body);
    });

    it.each(["BASIC", "summary"])(
      "gives 400 invalid_input for the view %j",
      async (view) => {
        cluster.add(PORTAL_BUILD);

        const res = await read("build-my-app-main-q8w4e", `?view=${view}`);

        expectInvalidInput(
          res,
          "The input is not valid. `view` must be one of: basic, full."
        );
      }
    );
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
      expect(res.json<RestErrorBody>().error).toMatchObject({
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
      expect(res.json<RestErrorBody>().error).toEqual({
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
      expect(res.json<RestErrorBody>().error).toMatchObject({
        reason: "archive_unreachable",
      });
    });

    it("gives 403 permission_denied with the verb get when the Caller cannot get the live run", async () => {
      cluster.getStatus = 403;

      const res = await read("review-my-app-f4il1");

      expect(res.statusCode).toBe(403);
      expect(res.json<RestErrorBody>().error.message).toContain(
        "no permission to get PipelineRuns in the namespace edp"
      );
    });

    it("gives 404 pipelinerun_not_found for a run that neither store has", async () => {
      const res = await read("ghost-run");

      expect(res.statusCode).toBe(404);
      expect(res.json<RestErrorBody>().error).toEqual({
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
      expect(res.json<RestErrorBody>().error).toMatchObject({
        reason: "archive_not_configured",
      });
    });

    it("gives 503 archive_unreachable for a run that is not live when the run history does not answer", async () => {
      history.state = "unreachable";

      const res = await read("review-my-app-f4il1");

      expect(res.statusCode).toBe(503);
      expect(res.json<RestErrorBody>().error).toEqual({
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
      expect(res.json<RestErrorBody>().error).toMatchObject({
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
      expect(res.json<RestErrorBody>().error).toMatchObject({
        code: "UNAUTHORIZED",
        reason: "unauthenticated",
      });
    });

    it("gives 401 unauthenticated for a Kubernetes 401 also when the run history has the run", async () => {
      history.archive(FAILED_REVIEW);
      cluster.getStatus = 401;

      const res = await read("review-my-app-f4il1");

      expect(res.statusCode).toBe(401);
      expect(res.json<RestErrorBody>().error).toMatchObject({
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
        expect(res.json<RestErrorBody>().error.code).toBe(code);
        expect(["code", "message", "reason"]).toEqual(
          expect.arrayContaining(Object.keys(res.json<RestErrorBody>().error))
        );
        for (const text of INTERNAL_TEXTS) {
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
      expect(res.json<RestErrorBody>().error).toMatchObject({
        reason: "invalid_input",
      });
    });
  });
});

describe("PATCH /rest/v1/pipelineruns/{name}", () => {
  const RUN = "review-my-app-x7k2p";

  function stop(
    name: string,
    body: Record<string, unknown> = { namespace: "team-a", state: "stopped" }
  ) {
    return app.inject({
      method: "PATCH",
      url: `/rest/v1/pipelineruns/${name}`,
      payload: body,
    });
  }

  it("stops a run that is in progress and answers the result of that run with 200", async () => {
    cluster.add(REVIEW_RUN_IN_PROGRESS);

    const res = await stop(RUN);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      namespace: "team-a",
      name: RUN,
      result: "stopping",
    });
    expect(k8s.patchResource).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "PipelineRun" }),
      RUN,
      "team-a",
      expect.objectContaining({ spec: { status: "CancelledRunFinally" } }),
      "merge"
    );
  });

  it("stops a run whose name has a dot and answers that name", async () => {
    const dotted = "build-my-app-release-0.4-x9k2p";
    cluster.add({ ...REVIEW_RUN_IN_PROGRESS, name: dotted });

    const res = await stop(dotted);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      namespace: "team-a",
      name: dotted,
      result: "stopping",
    });
  });

  it("answers skipped with already_stopping for a run that winds down a stop", async () => {
    cluster.add({
      ...REVIEW_RUN_IN_PROGRESS,
      condition: {
        type: "Succeeded",
        status: "Unknown",
        reason: "CancelledRunningFinally",
      },
    });

    const res = await stop(RUN);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      namespace: "team-a",
      name: RUN,
      result: "skipped",
      reason: "already_stopping",
    });
    expect(k8s.patchResource).not.toHaveBeenCalled();
  });

  it("answers skipped with already_done for a run that has ended", async () => {
    cluster.add({ ...FAILED_REVIEW, namespace: "team-a" });

    const res = await stop("review-my-app-f4il1");

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      namespace: "team-a",
      name: "review-my-app-f4il1",
      result: "skipped",
      reason: "already_done",
    });
    expect(k8s.patchResource).not.toHaveBeenCalled();
  });

  it("answers skipped with already_done for a run that only the run history has", async () => {
    history.archive({ ...FAILED_REVIEW, namespace: "team-a" });

    const res = await stop("review-my-app-f4il1");

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      result: "skipped",
      reason: "already_done",
    });
  });

  it("answers skipped with not_found for a run that no store has", async () => {
    const res = await stop("ghost-run");

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      namespace: "team-a",
      name: "ghost-run",
      result: "skipped",
      reason: "not_found",
    });
  });

  it("answers skipped with not_found when the run history does not answer", async () => {
    history.archive({ ...FAILED_REVIEW, namespace: "team-a" });
    history.state = "unreachable";

    const res = await stop("review-my-app-f4il1");

    expect(res.json()).toMatchObject({
      result: "skipped",
      reason: "not_found",
    });
  });

  it("answers failed with forbidden when the Caller has no right on the run", async () => {
    cluster.callerHasRbac = false;

    const res = await stop(RUN);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      namespace: "team-a",
      name: RUN,
      result: "failed",
      reason: "forbidden",
    });
    for (const internal of INTERNAL_TEXTS) {
      expect(res.body).not.toContain(internal);
    }
  });

  it("answers failed with error for a Kubernetes fault, with no internal text", async () => {
    cluster.getStatus = 500;
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const res = await stop(RUN);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      namespace: "team-a",
      name: RUN,
      result: "failed",
      reason: "error",
    });
    for (const internal of INTERNAL_TEXTS) {
      expect(res.body).not.toContain(internal);
    }
  });

  it("stops a run with no namespace in the default namespace of the Portal, and the answer holds that namespace", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "team-a");
    cluster.add(REVIEW_RUN_IN_PROGRESS);

    const res = await stop(RUN, { state: "stopped" });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      namespace: "team-a",
      name: RUN,
      result: "stopping",
    });
    expect(k8s.patchResource).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "PipelineRun" }),
      RUN,
      "team-a",
      expect.anything(),
      "merge"
    );
  });

  it("gives the input error of the build route for no namespace on a Portal with no default namespace, and stops nothing", async () => {
    vi.stubEnv("DEFAULT_CLUSTER_NAMESPACE", "");
    cluster.add(REVIEW_RUN_IN_PROGRESS);

    const res = await stop(RUN, { state: "stopped" });

    expect(res.statusCode).toBe(400);
    expect(res.json<RestErrorBody>().error).toEqual({
      code: "BAD_REQUEST",
      reason: "invalid_input",
      message:
        "The input is not valid. `namespace` is required: the Portal has no default namespace.",
    });
    expect(res.body).not.toContain("DEFAULT_CLUSTER_NAMESPACE");
    expect(k8s.getResource).not.toHaveBeenCalled();
    expect(k8s.patchResource).not.toHaveBeenCalled();
  });

  it.each([
    ["another state", { state: "running" }],
    ["no state", {}],
    ["a state that is not a string", { state: 1 }],
    ["an unknown field", { state: "stopped", uid: "x" }],
    ["a runs list", { state: "stopped", runs: [{ name: "run-a" }] }],
  ])("gives 400 for %s and stops nothing", async (_, body) => {
    cluster.add(REVIEW_RUN_IN_PROGRESS);

    const res = await stop(RUN, { namespace: "team-a", ...body });

    expect(res.statusCode).toBe(400);
    expect(res.json<RestErrorBody>().error.code).toBe("BAD_REQUEST");
    expect(k8s.getResource).not.toHaveBeenCalled();
    expect(k8s.patchResource).not.toHaveBeenCalled();
  });

  it("gives 400 invalid_input for a name that is not a Kubernetes name", async () => {
    const res = await stop("Not_A_Name");

    expect(res.statusCode).toBe(400);
    expect(res.json<RestErrorBody>().error).toMatchObject({
      reason: "invalid_input",
    });
    expect(k8s.getResource).not.toHaveBeenCalled();
  });

  it("answers the JSON 404 for POST /rest/v1/pipelineruns/stop", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/rest/v1/pipelineruns/stop",
      payload: { runs: [{ namespace: "team-a", name: RUN }] },
    });

    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({
      error: { code: "NOT_FOUND", message: "Not Found" },
    });
    expect(k8s.patchResource).not.toHaveBeenCalled();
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
