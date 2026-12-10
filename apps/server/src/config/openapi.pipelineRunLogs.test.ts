import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import {
  FakeCluster,
  FakeRunHistory,
  INTERNAL_TEXTS,
  type RunFixture,
  type TaskRunFixture,
} from "./__fixtures__/pipelineRunStores.js";
import {
  createRestTestApp,
  type RestErrorBody,
} from "./__fixtures__/restTestApp.js";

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

interface LogsBody {
  state: string;
  text?: string;
  totalLines?: number;
  returnedLines?: number;
  matchedLines?: number;
  searchedLines?: number;
  truncated?: boolean;
  stepFiltered?: boolean;
  reason?: string;
  retryAfterSeconds?: number;
}

function logs(name: string, query: Record<string, string | number>) {
  const search = new URLSearchParams(
    Object.entries(query).map(([key, value]) => [key, String(value)])
  );
  return app.inject({
    method: "GET",
    url: `/rest/v1/pipelineruns/${name}/logs?${search}`,
  });
}

const ENDED = {
  type: "Succeeded",
  status: "False",
  reason: "Failed",
  message: "Tasks Completed: 2 (Failed: 1, Cancelled 0), Skipped: 1",
};

function testTask(
  log: string | undefined,
  extra: Partial<TaskRunFixture> = {}
): TaskRunFixture {
  return {
    name: "review-my-app-l0gs1-test",
    pipelineTask: "test",
    condition: { type: "Succeeded", status: "False", reason: "Failed" },
    startTime: "2026-12-10T11:01:00Z",
    completionTime: "2026-12-10T11:04:00Z",
    steps: [
      { name: "install", terminated: { exitCode: 0, reason: "Completed" } },
      { name: "unit", terminated: { exitCode: 1, reason: "Error" } },
      { name: "report", terminated: { exitCode: 1, reason: "Error" } },
    ],
    log,
    ...extra,
  };
}

function run(
  taskRuns: TaskRunFixture[],
  extra: Partial<RunFixture> = {}
): RunFixture {
  return {
    name: "review-my-app-l0gs1",
    creationTimestamp: "2026-12-10T11:00:00Z",
    labels: {
      "app.edp.epam.com/codebase": "my-app",
      "app.edp.epam.com/pipelinetype": "review",
    },
    condition: ENDED,
    startTime: "2026-12-10T11:00:01Z",
    completionTime: "2026-12-10T11:05:00Z",
    pipelineTasks: { tasks: ["test", "deploy"], finally: ["cleanup"] },
    taskRuns,
    ...extra,
  };
}

const secondsAgo = (seconds: number) =>
  new Date(Date.now() - seconds * 1000).toISOString();

const numbered = (count: number, prefix = "[unit] ") =>
  Array.from({ length: count }, (_, i) => `${prefix}line ${i + 1}`);

describe("GET /rest/v1/pipelineruns/:name/logs", () => {
  it("returns the last 100 lines of a Task log of 500 lines with no parameters", async () => {
    const lines = numbered(500, "");
    history.archive(run([testTask(`${lines.join("\n")}\n`)]));

    const res = await logs("review-my-app-l0gs1", { task: "test" });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      state: "available",
      text: lines.slice(400).join("\n"),
      totalLines: 500,
      returnedLines: 100,
      truncated: true,
      stepFiltered: false,
    });
  });

  it("reads the run of the default namespace when the request has no namespace", async () => {
    history.archive(run([testTask("[unit] edp\n")]));
    history.archive({
      ...run([testTask("[unit] team-a\n")]),
      namespace: "team-a",
    });

    const byDefault = await logs("review-my-app-l0gs1", { task: "test" });
    const byNamespace = await logs("review-my-app-l0gs1", {
      task: "test",
      namespace: "team-a",
    });

    expect(byDefault.json<LogsBody>().text).toBe("[unit] edp");
    expect(byNamespace.json<LogsBody>().text).toBe("[unit] team-a");
  });

  describe("input", () => {
    it.each<[string, Record<string, string | number>, string]>([
      ["lines 0", { task: "test", lines: 0 }, "`lines` must be 1 or more."],
      [
        "lines 1001",
        { task: "test", lines: 1001 },
        "`lines` must be 1000 or less.",
      ],
      [
        "lines 1.5",
        { task: "test", lines: 1.5 },
        "`lines` must be an integer.",
      ],
      [
        "lines abc",
        { task: "test", lines: "abc" },
        "`lines` must be a number.",
      ],
      [
        "contains of 201 characters",
        { task: "test", contains: "x".repeat(201) },
        "`contains` must have 200 or fewer characters.",
      ],
      ["no task", {}, "`task` is required."],
      [
        "a task name that is not a Tekton Task name",
        { task: "Test_Task" },
        "`task` has a format that is not valid.",
      ],
      [
        "a step name that is not a Step name",
        { task: "test", step: "Unit Step" },
        "`step` has a format that is not valid.",
      ],
    ])("gives 400 invalid_input for %s", async (_, query, rule) => {
      history.archive(run([testTask("[unit] x\n")]));

      const res = await logs("review-my-app-l0gs1", query);

      expect(res.statusCode).toBe(400);
      expect(res.json<RestErrorBody>().error).toEqual({
        code: "BAD_REQUEST",
        reason: "invalid_input",
        message: `The input is not valid. ${rule}`,
      });
    });

    it.each([1, 1000])("accepts lines %i", async (lines) => {
      history.archive(run([testTask(`${numbered(1500).join("\n")}\n`)]));

      const res = await logs("review-my-app-l0gs1", { task: "test", lines });

      expect(res.json()).toMatchObject({
        state: "available",
        returnedLines: lines,
      });
    });

    it("accepts contains of 200 characters", async () => {
      history.archive(run([testTask(`[unit] ${"x".repeat(300)}\n`)]));

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        contains: "X".repeat(200),
      });

      expect(res.json()).toMatchObject({ state: "available", matchedLines: 1 });
    });
  });

  describe("Step selection", () => {
    const STEP_LOG = [
      "[prepare] 2026/12/10 11:01:00 Entrypoint initialization",
      "[install] added 812 packages",
      "[unit] PASS a.test.ts",
      `[unit] \u001b[31mFAIL\u001b[0m b.test.ts`,
      "[report] skipped",
      "",
    ].join("\n");

    it("returns the lines of the Step with no prefix and no escape sequence", async () => {
      history.archive(run([testTask(STEP_LOG)]));

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "unit",
      });

      expect(res.json()).toEqual({
        state: "available",
        text: "PASS a.test.ts\nFAIL b.test.ts",
        totalLines: 2,
        returnedLines: 2,
        truncated: false,
        stepFiltered: true,
      });
      expect(res.body).not.toContain("\\u001b");
    });

    it("returns the Task log with stepFiltered false for a Step with no prefixed lines", async () => {
      history.archive(run([testTask(STEP_LOG)]));

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "lint",
      });

      expect(res.json()).toMatchObject({
        state: "available",
        totalLines: 5,
        stepFiltered: false,
      });
      expect(res.json<LogsBody>().text).toMatch(/^\[prepare\] /);
      expect(res.json<LogsBody>().text).not.toContain("\u001b");
    });

    it("returns the lines of each attempt of a retried Task, the newest last", async () => {
      history.archive(
        run([
          testTask(
            [
              "[prepare] attempt start",
              "[unit] attempt 1 failed",
              "[prepare] attempt start",
              "[unit] attempt 2 failed",
              "[prepare] attempt start",
              "[unit] attempt 3 passed",
              "",
            ].join("\n"),
            { retries: 2 }
          ),
        ])
      );

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "unit",
      });

      expect(res.json<LogsBody>().text).toBe(
        "attempt 1 failed\nattempt 2 failed\nattempt 3 passed"
      );
    });

    it("returns the logs of each TaskRun of a matrix Task in sequence", async () => {
      history.archive(
        run([
          testTask("[unit] node 20\n", { name: "review-my-app-l0gs1-test-0" }),
          testTask("[unit] node 22\n", { name: "review-my-app-l0gs1-test-1" }),
        ])
      );

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "unit",
      });

      expect(res.json<LogsBody>().text).toBe("node 20\nnode 22");
    });

    it("returns notReady notArchivedYet when one TaskRun of a matrix Task has no Log record yet", async () => {
      const stored = { resultUid: randomUUID(), recordUid: randomUUID() };
      const taskRuns = [
        testTask("[unit] node 20\n", { name: "review-my-app-l0gs1-test-0" }),
        testTask(undefined, {
          name: "review-my-app-l0gs1-test-1",
          completionTime: secondsAgo(5),
        }),
      ];
      cluster.add(run(taskRuns, { stored }));
      history.archive(run(taskRuns, { stored }), stored.resultUid);

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "unit",
      });

      expect(res.json()).toMatchObject({
        state: "notReady",
        reason: "notArchivedYet",
      });
    });
  });

  it("reads each TaskRun of a matrix Task that has more TaskRuns than one page of the run history", async () => {
    const count = 120;
    history.archive(
      run(
        Array.from({ length: count }, (_, i) =>
          testTask(`[unit] cell ${i}\n`, {
            name: `review-my-app-l0gs1-test-${String(i).padStart(3, "0")}`,
          })
        )
      )
    );

    const res = await logs("review-my-app-l0gs1", {
      task: "test",
      step: "unit",
      lines: 1000,
    });

    const body = res.json<LogsBody>();
    expect(body).toMatchObject({ totalLines: count, truncated: false });
    expect(body.text!.split("\n")).toEqual(
      Array.from({ length: count }, (_, i) => `cell ${i}`)
    );
  });

  describe("text filter", () => {
    it("matches a line with ERROR for contains error", async () => {
      history.archive(
        run([testTask("[unit] ok\n[unit] ERROR: boom\n[unit] done\n")])
      );

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "unit",
        contains: "error",
      });

      expect(res.json()).toEqual({
        state: "available",
        text: "ERROR: boom",
        totalLines: 3,
        matchedLines: 1,
        returnedLines: 1,
        truncated: false,
        stepFiltered: true,
      });
    });

    it("finds a match that is older than the line limit, then keeps the last matches", async () => {
      const lines = numbered(5000);
      lines[9] = "[unit] FATAL first cause";
      lines[4000] = "[unit] FATAL second cause";
      lines[4999] = "[unit] FATAL third cause";
      history.archive(run([testTask(`${lines.join("\n")}\n`)]));

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "unit",
        contains: "fatal",
        lines: 2,
      });

      expect(res.json()).toEqual({
        state: "available",
        text: "FATAL second cause\nFATAL third cause",
        totalLines: 5000,
        matchedLines: 3,
        returnedLines: 2,
        truncated: true,
        stepFiltered: true,
      });
    });

    it("applies the filter to the text with no escape sequence", async () => {
      history.archive(
        run([
          testTask(
            "[unit] \u001b[1mBuild\u001b[0m \u001b[31mfailed\u001b[0m\n"
          ),
        ])
      );

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "unit",
        contains: "build failed",
      });

      expect(res.json()).toMatchObject({
        state: "available",
        text: "Build failed",
      });
    });

    it("applies the filter to the Task log when the Step has no prefixed lines", async () => {
      history.archive(run([testTask("[unit] ok\n[report] Error 1\n")]));

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "lint",
        contains: "error",
      });

      expect(res.json()).toMatchObject({
        state: "available",
        text: "[report] Error 1",
        totalLines: 2,
        matchedLines: 1,
        stepFiltered: false,
      });
    });

    it("returns noMatch for the Step when only a line of another Step matches", async () => {
      history.archive(
        run([testTask("[install] error: x\n[unit] ok\n[unit] done\n")])
      );

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "unit",
        contains: "error",
      });

      expect(res.json()).toEqual({ state: "noMatch", searchedLines: 2 });
    });

    it("returns noMatch for a filter with an escape character, which the cleaned text never holds", async () => {
      history.archive(run([testTask("[unit] \u001b[31mred\u001b[0m\n")]));

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "unit",
        contains: "\u001b[31m",
      });

      expect(res.json()).toEqual({ state: "noMatch", searchedLines: 1 });
    });

    it("returns noMatch with searchedLines when no line matches", async () => {
      history.archive(run([testTask("[unit] ok\n[unit] done\n[report] x\n")]));

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "unit",
        contains: "panic",
      });

      expect(res.json()).toEqual({ state: "noMatch", searchedLines: 2 });
    });
  });

  describe("size cap", () => {
    it("drops the oldest lines of a text of more than 256 KiB and sets truncated", async () => {
      const line = (i: number) =>
        `[unit] ${String(i).padStart(4, "0")} ${"é".repeat(1000)}`;
      history.archive(
        run([
          testTask(
            `${Array.from({ length: 300 }, (_, i) => line(i + 1)).join("\n")}\n`
          ),
        ])
      );

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "unit",
        lines: 1000,
      });

      const body = res.json<LogsBody>();
      // Each line is 2005 bytes of UTF-8 and a line feed: 130 lines fit in 262144 bytes, 131 do not.
      expect(body).toMatchObject({
        state: "available",
        totalLines: 300,
        returnedLines: 130,
        truncated: true,
      });
      expect(Buffer.byteLength(body.text!)).toBeLessThanOrEqual(256 * 1024);
      expect(body.text!.split("\n")[0]).toMatch(/^0171 /);
      expect(body.text!.split("\n").at(-1)).toMatch(/^0300 /);
    });

    it("matches contains in the part of a long line after the cut", async () => {
      history.archive(
        run([testTask(`[unit] ${"x".repeat(70_000)} FATAL here\n[unit] ok\n`)])
      );

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "unit",
        contains: "fatal here",
      });

      expect(res.json()).toEqual({
        state: "available",
        text: "x".repeat(65_536),
        totalLines: 2,
        matchedLines: 1,
        returnedLines: 1,
        truncated: true,
        stepFiltered: true,
      });
    });

    it.each([
      ["only escape sequences", "\u001b[0m", 1, ""],
      [
        "text, then escape sequences",
        "[unit] ok\n\u001b[0m\u001b[K",
        2,
        "[unit] ok\n",
      ],
    ])(
      "counts a final line of %s with no line feed",
      async (_, log, totalLines, text) => {
        history.archive(run([testTask(log)]));

        const res = await logs("review-my-app-l0gs1", { task: "test" });

        expect(res.json()).toMatchObject({
          state: "available",
          totalLines,
          text,
        });
      }
    );

    it("cuts a longer line before a character of two code units, not inside it", async () => {
      history.archive(
        run([testTask(`[unit] ${"a".repeat(65_535)}😀${"b".repeat(100)}\n`)])
      );

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "unit",
      });

      expect(res.json()).toMatchObject({
        text: "a".repeat(65_535),
        truncated: true,
      });
    });

    it("keeps the first 65536 characters of a longer line and sets truncated", async () => {
      history.archive(run([testTask(`[unit] ${"y".repeat(70_000)}\n`)]));

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "unit",
      });

      expect(res.json()).toMatchObject({
        state: "available",
        text: "y".repeat(65_536),
        returnedLines: 1,
        truncated: true,
      });
    });
  });

  describe("states", () => {
    const IN_PROGRESS = {
      type: "Succeeded",
      status: "Unknown",
      reason: "Running",
    };

    it("returns notReady runInProgress with no retryAfterSeconds for a failed Task of a run in progress", async () => {
      cluster.add(
        run([testTask(undefined)], {
          condition: IN_PROGRESS,
          completionTime: undefined,
        })
      );

      const res = await logs("review-my-app-l0gs1", { task: "test" });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        state: "notReady",
        reason: "runInProgress",
      });
    });

    it("returns notReady runInProgress for a run that Tekton has not resolved yet: no Pipeline spec, no TaskRun", async () => {
      cluster.add(
        run([], {
          condition: undefined,
          startTime: undefined,
          completionTime: undefined,
          pipelineTasks: undefined,
        })
      );

      const res = await logs("review-my-app-l0gs1", {
        task: "fetch-repository",
      });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        state: "notReady",
        reason: "runInProgress",
      });
    });

    it("returns notReady notArchivedYet with retryAfterSeconds 2 for a run that ended a short time ago and the run history does not have", async () => {
      cluster.add(
        run([testTask(undefined)], { completionTime: secondsAgo(5) })
      );

      const res = await logs("review-my-app-l0gs1", { task: "test" });

      expect(res.json()).toEqual({
        state: "notReady",
        reason: "notArchivedYet",
        retryAfterSeconds: 2,
      });
    });

    it("returns unavailable logNotStored for a run that ended long ago and the run history does not have", async () => {
      cluster.add(
        run([testTask(undefined)], { completionTime: secondsAgo(600) })
      );

      const res = await logs("review-my-app-l0gs1", { task: "test" });

      expect(res.json()).toEqual({
        state: "unavailable",
        reason: "logNotStored",
      });
    });

    it("returns notReady notArchivedYet for a Task that ended a short time ago and has no Log record yet", async () => {
      const stored = { resultUid: randomUUID(), recordUid: randomUUID() };
      const ended = testTask(undefined, {
        completionTime: new Date(Date.now() - 5_000).toISOString(),
      });
      cluster.add(run([ended], { stored }));
      history.archive(run([ended], { stored }), stored.resultUid);

      const res = await logs("review-my-app-l0gs1", { task: "test" });

      expect(res.json()).toEqual({
        state: "notReady",
        reason: "notArchivedYet",
        retryAfterSeconds: 2,
      });
    });

    it("returns unavailable logNotStored for a Task that ended long ago with no Log record while the cluster holds the run", async () => {
      const stored = { resultUid: randomUUID(), recordUid: randomUUID() };
      const ended = testTask(undefined, {
        completionTime: new Date(Date.now() - 10 * 60_000).toISOString(),
      });
      cluster.add(run([ended], { stored }));
      history.archive(run([ended], { stored }), stored.resultUid);

      const res = await logs("review-my-app-l0gs1", { task: "test" });

      expect(res.json()).toEqual({
        state: "unavailable",
        reason: "logNotStored",
      });
    });

    it("returns unavailable logNotStored for a custom Task, which runs with no TaskRun", async () => {
      const archived = run([testTask("[unit] x\n")], {
        pipelineTasks: { tasks: ["test", "approve"] },
      });
      history.archive({
        ...archived,
        customRuns: [
          { name: "review-my-app-l0gs1-approve", pipelineTask: "approve" },
        ],
      });

      const res = await logs("review-my-app-l0gs1", { task: "approve" });

      expect(res.json()).toEqual({
        state: "unavailable",
        reason: "logNotStored",
      });
    });

    it("reads the log of an ended run that the cluster still holds from the run history", async () => {
      const stored = { resultUid: randomUUID(), recordUid: randomUUID() };
      cluster.add(run([testTask(undefined)], { stored }));
      history.archive(
        run([testTask("[unit] archived\n")], { stored }),
        stored.resultUid
      );

      const res = await logs("review-my-app-l0gs1", { task: "test" });

      expect(res.json()).toMatchObject({
        state: "available",
        text: "[unit] archived",
      });
    });

    it.each([
      ["a skipped Task", "deploy"],
      ["a finally Task that did not run", "cleanup"],
    ])("returns unavailable taskNotRun for %s", async (_, task) => {
      history.archive(run([testTask("[unit] x\n")]));

      const res = await logs("review-my-app-l0gs1", { task });

      expect(res.json()).toEqual({
        state: "unavailable",
        reason: "taskNotRun",
      });
    });

    it("returns unavailable taskNotRun for a skipped Task of an ended run that only the cluster holds", async () => {
      cluster.add(run([testTask(undefined)]));

      const res = await logs("review-my-app-l0gs1", { task: "deploy" });

      expect(res.json()).toEqual({
        state: "unavailable",
        reason: "taskNotRun",
      });
    });

    it("returns unavailable logNotStored when the run history has no Log record of an archived run", async () => {
      history.archive(run([testTask(undefined)]));

      const res = await logs("review-my-app-l0gs1", { task: "test" });

      expect(res.json()).toEqual({
        state: "unavailable",
        reason: "logNotStored",
      });
    });

    it("returns unavailable logNotStored when the upload of the log failed", async () => {
      history.archive(
        run([
          testTask(undefined, {
            logStoreError: "rpc error: code = Unavailable",
          }),
        ])
      );

      const res = await logs("review-my-app-l0gs1", { task: "test" });

      expect(res.json()).toEqual({
        state: "unavailable",
        reason: "logNotStored",
      });
    });

    it("returns empty for a log of zero bytes", async () => {
      history.archive(run([testTask("")]));

      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "unit",
        contains: "x",
      });

      expect(res.json()).toEqual({ state: "empty", totalLines: 0 });
      expect(history.logReads).toEqual([]);
    });

    it("returns notReady notArchivedYet for a Log record of zero bytes of a Task that ended a short time ago", async () => {
      history.archive(run([testTask("", { completionTime: secondsAgo(5) })]));

      const res = await logs("review-my-app-l0gs1", { task: "test" });

      expect(res.json()).toMatchObject({
        state: "notReady",
        reason: "notArchivedYet",
      });
    });
  });

  describe("failure cause", () => {
    it("has the excerpt that the logs call gives with lines 25 for the failed Step", async () => {
      const log = [
        "[install] added 812 packages",
        ...numbered(38),
        `[unit] \u001b[31mFAIL\u001b[0m src/app.test.ts\r`,
        "[unit] npm ERR! Test failed.",
        "[report] skipped",
        "",
      ].join("\n");
      history.archive(run([testTask(log)]));

      const read = await app.inject({
        method: "GET",
        url: "/rest/v1/pipelineruns/review-my-app-l0gs1",
      });
      const res = await logs("review-my-app-l0gs1", {
        task: "test",
        step: "unit",
        lines: 25,
      });

      const { failureCause } = read.json<{
        failureCause: { task: string; step: string; excerpt: string };
      }>();
      expect(failureCause).toMatchObject({ task: "test", step: "unit" });
      expect(failureCause.excerpt).toBe(res.json<LogsBody>().text);
      expect(failureCause.excerpt.split("\n")).toHaveLength(25);
    });

    it("has no excerpt for a failed Task whose log has zero bytes", async () => {
      history.archive(run([testTask("")]));

      const read = await app.inject({
        method: "GET",
        url: "/rest/v1/pipelineruns/review-my-app-l0gs1",
      });

      expect(read.json()).toMatchObject({
        failureCause: { task: "test", step: "unit", excerpt: null },
      });
    });
  });

  describe("errors", () => {
    it("gives 404 task_not_found for a Task name that is not in the run", async () => {
      history.archive(run([testTask("[unit] x\n")]));

      const res = await logs("review-my-app-l0gs1", { task: "lint" });

      expect(res.statusCode).toBe(404);
      expect(res.json<RestErrorBody>().error).toEqual({
        code: "NOT_FOUND",
        reason: "task_not_found",
        message:
          "The PipelineRun review-my-app-l0gs1 has no Task lint. The read call of the PipelineRun gives the Task names.",
      });
    });

    it("gives 404 task_not_found for the TaskRun name instead of the Task name", async () => {
      history.archive(
        run([testTask("[unit] x\n", { name: "review-my-app-l0gs1-test" })])
      );

      const res = await logs("review-my-app-l0gs1", {
        task: "review-my-app-l0gs1-test",
      });

      expect(res.json<RestErrorBody>().error.reason).toBe("task_not_found");
    });

    it("gives 404 task_not_found for a run in progress", async () => {
      cluster.add(
        run([testTask(undefined)], {
          condition: {
            type: "Succeeded",
            status: "Unknown",
            reason: "Running",
          },
        })
      );

      const res = await logs("review-my-app-l0gs1", { task: "lint" });

      expect(res.statusCode).toBe(404);
      expect(res.json<RestErrorBody>().error.reason).toBe("task_not_found");
    });

    it("gives 404 pipelinerun_not_found for a run that neither store has", async () => {
      const res = await logs("ghost-run", { task: "test" });

      expect(res.statusCode).toBe(404);
      expect(res.json<RestErrorBody>().error.reason).toBe(
        "pipelinerun_not_found"
      );
    });

    it("gives 404 archive_not_configured also for a live run in progress", async () => {
      history.state = "notConfigured";
      cluster.add(
        run([testTask(undefined)], {
          condition: {
            type: "Succeeded",
            status: "Unknown",
            reason: "Running",
          },
        })
      );

      const res = await logs("review-my-app-l0gs1", { task: "test" });

      expect(res.statusCode).toBe(404);
      expect(res.json<RestErrorBody>().error).toEqual({
        code: "NOT_FOUND",
        reason: "archive_not_configured",
        message:
          "The run history is not configured. It is the only source of logs and of PipelineRuns that are not live. " +
          "A later call does not help.",
      });
    });

    it("gives 503 archive_unreachable for an ended live run when the run history does not answer", async () => {
      const stored = { resultUid: randomUUID(), recordUid: randomUUID() };
      cluster.add(run([testTask(undefined)], { stored }));
      history.state = "unreachable";

      const res = await logs("review-my-app-l0gs1", { task: "test" });

      expect(res.statusCode).toBe(503);
      expect(res.json<RestErrorBody>().error.reason).toBe(
        "archive_unreachable"
      );
    });

    it("gives 503 archive_unreachable and logs the cause under the request id when the log read fails", async () => {
      history.archive(run([testTask("[unit] x\n")]));
      history.logsUnreachable = true;

      const res = await logs("review-my-app-l0gs1", { task: "test" });

      expect(res.statusCode).toBe(503);
      expect(res.json<RestErrorBody>().error).toEqual({
        code: "SERVICE_UNAVAILABLE",
        reason: "archive_unreachable",
        message: "The run history does not answer. A later call can succeed.",
      });
      for (const text of INTERNAL_TEXTS) expect(res.body).not.toContain(text);
      const requestId = res.headers["x-request-id"];
      expect(requestId).toMatch(/^[0-9a-f-]{36}$/);
      expect(
        logLines.some(
          (line) =>
            line.includes(`"reqId":"${requestId}"`) &&
            line.includes("unreachable")
        )
      ).toBe(true);
    });

    it.each<[number, number, string]>([
      [401, 401, "unauthenticated"],
      [500, 500, "INTERNAL_SERVER_ERROR"],
    ])(
      "gives %i of the live store as %i with no internal text",
      async (k8sStatus, status, tag) => {
        cluster.getStatus = k8sStatus;

        const res = await logs("review-my-app-l0gs1", { task: "test" });

        expect(res.statusCode).toBe(status);
        const { error } = res.json<RestErrorBody>();
        expect([error.reason, error.code]).toContain(tag);
        for (const text of INTERNAL_TEXTS) expect(res.body).not.toContain(text);
      }
    );

    it("returns the log of an archived run to a Caller with no Kubernetes permission", async () => {
      history.archive(run([testTask("[unit] x\n")]));
      cluster.callerHasRbac = false;

      const res = await logs("review-my-app-l0gs1", { task: "test" });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ state: "available" });
    });

    it("gives 403 permission_denied when the Caller cannot get a run that the run history does not have", async () => {
      cluster.add(run([testTask(undefined)]));
      cluster.callerHasRbac = false;

      const res = await logs("review-my-app-l0gs1", { task: "test" });

      expect(res.statusCode).toBe(403);
      expect(res.json<RestErrorBody>().error).toMatchObject({
        reason: "permission_denied",
        message: expect.stringContaining(
          "no permission to get PipelineRuns in the namespace edp"
        ),
      });
    });
  });
});
