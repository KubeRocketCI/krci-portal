import { createMockedContext } from "../../../../__mocks__/context.js";
import { createCaller } from "../../../../routers/index.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockGetRecord = vi.fn();
const mockListRecords = vi.fn();
const mockGetLogContent = vi.fn();

vi.mock("../../../../clients/tektonResults/index.js", () => ({
  createTektonResultsClient: () => ({
    getRecord: mockGetRecord,
    listRecords: mockListRecords,
    getLogContent: mockGetLogContent,
  }),
}));

describe("tektonResults.getPipelineRunLogs", () => {
  let mockContext: ReturnType<typeof createMockedContext>;

  beforeEach(() => {
    mockContext = createMockedContext();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("should return formatted logs for PipelineRun with TaskRun logs", async () => {
    const childRefs = [{ pipelineTaskName: "task-1", name: "taskrun-1" }];
    const pipelineRunData = Buffer.from(JSON.stringify({ status: { childReferences: childRefs } })).toString("base64");
    mockGetRecord.mockResolvedValueOnce({
      data: { value: pipelineRunData },
    });
    const logRecordData = Buffer.from(JSON.stringify({ status: { isStored: true, size: 10 } })).toString("base64");
    mockListRecords.mockResolvedValueOnce({
      records: [
        {
          name: "default/results/result-uid/records/log-record-uid",
          data: { value: logRecordData },
        },
      ],
    });
    mockGetLogContent.mockResolvedValueOnce("line 1\nline 2\n");

    const caller = createCaller(mockContext);
    const result = await caller.tektonResults.getPipelineRunLogs({
      namespace: "default",
      resultUid: "a0a0a0a0-b1b1-c2c2-d3d3-e4e4e4e4e4e4",
      recordUid: "b1b1b1b1-c2c2-d3d3-e4e4-f5f5f5f5f5f5",
    });

    expect(result.logs).toContain("task-1");
    expect(result.logs).toContain("taskrun-1");
    expect(result.logs).toContain("line 1");
    expect(mockGetRecord).toHaveBeenCalledWith(
      "a0a0a0a0-b1b1-c2c2-d3d3-e4e4e4e4e4e4",
      "b1b1b1b1-c2c2-d3d3-e4e4-f5f5f5f5f5f5"
    );
  });

  it("should return message when no logs available", async () => {
    const emptyPipelineRunData = Buffer.from(JSON.stringify({ status: { childReferences: [] } })).toString("base64");
    mockGetRecord.mockResolvedValueOnce({
      data: { value: emptyPipelineRunData },
    });

    const caller = createCaller(mockContext);
    const result = await caller.tektonResults.getPipelineRunLogs({
      namespace: "default",
      resultUid: "a0a0a0a0-b1b1-c2c2-d3d3-e4e4e4e4e4e4",
      recordUid: "b1b1b1b1-c2c2-d3d3-e4e4-f5f5f5f5f5f5",
    });

    expect(result.logs).toBe("No logs available for this PipelineRun");
  });

  it("isolates a childRef name carrying a quote to a per-task error and keeps it out of any filter", async () => {
    const childRefs = [
      { pipelineTaskName: "task-1", name: "taskrun-1" },
      { pipelineTaskName: "evil-task", name: "evil'name" },
    ];
    const pipelineRunData = Buffer.from(JSON.stringify({ status: { childReferences: childRefs } })).toString("base64");
    mockGetRecord.mockResolvedValueOnce({ data: { value: pipelineRunData } });
    mockListRecords.mockResolvedValue({ records: [] });

    const caller = createCaller(mockContext);
    const result = await caller.tektonResults.getPipelineRunLogs({
      namespace: "default",
      resultUid: "a0a0a0a0-b1b1-c2c2-d3d3-e4e4e4e4e4e4",
      recordUid: "b1b1b1b1-c2c2-d3d3-e4e4-f5f5f5f5f5f5",
    });

    expect(result.logs).toContain("evil-task");
    expect(result.logs).toContain("The logs of this TaskRun are not available.");

    expect(mockListRecords).toHaveBeenCalledTimes(1);
    expect(mockListRecords.mock.calls[0]?.[1]?.filter).toContain("'taskrun-1'");
    for (const call of mockListRecords.mock.calls) {
      expect(call?.[1]?.filter).not.toContain("evil'name");
    }
  });

  function callerWithLog() {
    const log = { error: vi.fn() };
    const caller = createCaller({ ...mockContext, req: { log } as unknown as typeof mockContext.req });
    return { caller, log };
  }

  function primePipelineRun() {
    const childRefs = [{ pipelineTaskName: "task-1", name: "taskrun-1" }];
    const pipelineRunData = Buffer.from(JSON.stringify({ status: { childReferences: childRefs } })).toString("base64");
    mockGetRecord.mockResolvedValueOnce({ data: { value: pipelineRunData } });
  }

  const INPUT = {
    namespace: "default",
    resultUid: "a0a0a0a0-b1b1-c2c2-d3d3-e4e4e4e4e4e4",
    recordUid: "b1b1b1b1-c2c2-d3d3-e4e4-f5f5f5f5f5f5",
  };

  it("sends a fixed text for a failed TaskRun read and logs the error", async () => {
    primePipelineRun();
    const failure = new Error("connect ECONNREFUSED 10.96.0.1:8080");
    mockListRecords.mockRejectedValueOnce(failure);
    const { caller, log } = callerWithLog();

    const result = await caller.tektonResults.getPipelineRunLogs(INPUT);

    expect(result.logs).toContain("The logs of this TaskRun are not available.");
    expect(result.logs).not.toContain("10.96.0.1");
    expect(log.error).toHaveBeenCalledWith({ err: failure, taskRunName: "taskrun-1" }, "TaskRun log read failed");
  });

  it("sends a fixed text for a log that is not stored and logs the storage error", async () => {
    primePipelineRun();
    const storeError = "PutObject https://s3.internal.example:9000/logs: connection refused";
    const logRecordData = Buffer.from(
      JSON.stringify({ status: { isStored: false, size: 0, errorOnStoreMsg: storeError } })
    ).toString("base64");
    mockListRecords.mockResolvedValueOnce({
      records: [{ name: "default/results/result-uid/records/log-record-uid", data: { value: logRecordData } }],
    });
    const { caller, log } = callerWithLog();

    const result = await caller.tektonResults.getPipelineRunLogs(INPUT);

    expect(result.logs).toContain("Log content not stored");
    expect(result.logs).not.toContain("s3.internal.example");
    expect(log.error).toHaveBeenCalledWith(
      { errorOnStoreMsg: storeError, taskRunName: "taskrun-1" },
      "TaskRun log was not stored"
    );
  });

  it("should throw on client error", async () => {
    mockGetRecord.mockRejectedValueOnce(new Error("Connection refused"));

    const caller = createCaller(mockContext);
    await expect(
      caller.tektonResults.getPipelineRunLogs({
        namespace: "default",
        resultUid: "a0a0a0a0-b1b1-c2c2-d3d3-e4e4e4e4e4e4",
        recordUid: "b1b1b1b1-c2c2-d3d3-e4e4-f5f5f5f5f5f5",
      })
    ).rejects.toThrow("Connection refused");
  });
});
