import { createMockedContext } from "../../../../__mocks__/context.js";
import { createCaller } from "../../../../routers/index.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeResultToPipelineRun } from "@my-project/shared";

const mockListResults = vi.fn();

vi.mock("../../../../clients/tektonResults/index.js", () => ({
  createTektonResultsClient: () => ({
    listResults: mockListResults,
  }),
}));

describe("tektonResults.getPipelineRunResults", () => {
  let mockContext: ReturnType<typeof createMockedContext>;

  beforeEach(() => {
    mockContext = createMockedContext();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("should return results with type filter when no user filter is provided", async () => {
    mockListResults.mockResolvedValueOnce({
      results: [
        {
          name: "test-ns/results/uid-1",
          uid: "uid-1",
          create_time: "2025-01-01T00:00:00Z",
          update_time: "2025-01-01T00:01:00Z",
          annotations: { repo: "my-repo" },
          summary: {
            record: "test-ns/results/uid-1/records/uid-1",
            type: "tekton.dev/v1.PipelineRun",
            status: "SUCCESS",
          },
        },
        {
          name: "test-ns/results/uid-2",
          uid: "uid-2",
          create_time: "2025-01-01T00:02:00Z",
          update_time: "2025-01-01T00:03:00Z",
          annotations: {},
          summary: {
            record: "test-ns/results/uid-2/records/uid-2",
            type: "tekton.dev/v1.PipelineRun",
            status: "FAILURE",
          },
        },
      ],
      next_page_token: "token-abc",
    });

    const caller = createCaller(mockContext);
    const result = await caller.tektonResults.getPipelineRunResults({
      namespace: "test-ns",
    });

    expect(result.results).toHaveLength(2);
    expect(result.results[0].name).toBe("test-ns/results/uid-1");
    expect(result.results[1].uid).toBe("uid-2");
    expect(result.nextPageToken).toBe("token-abc");

    expect(mockListResults).toHaveBeenCalledWith({
      filter: "summary.type == 'tekton.dev/v1.PipelineRun'",
      pageSize: 50,
      pageToken: undefined,
      orderBy: "create_time desc",
    });
  });

  it("gives an ended run Failed for a missing summary status and Unknown for a status outside the enum", async () => {
    const endedResult = (uid: string, status?: string) => ({
      name: `test-ns/results/${uid}`,
      uid,
      create_time: "2025-01-01T00:00:00Z",
      update_time: "2025-01-01T00:01:00Z",
      summary: {
        record: `test-ns/results/${uid}/records/${uid}`,
        type: "tekton.dev/v1.PipelineRun",
        end_time: "2025-01-01T00:05:00Z",
        ...(status === undefined ? {} : { status }),
      },
    });
    mockListResults.mockResolvedValueOnce({
      results: [endedResult("uid-1"), endedResult("uid-2", "SKIPPED")],
    });

    const caller = createCaller(mockContext);
    const { results } = await caller.tektonResults.getPipelineRunResults({ namespace: "test-ns" });

    expect(results.map((result) => result.summary?.status)).toEqual(["UNKNOWN", "UNRECOGNIZED"]);
    expect(
      results.map((result) => normalizeResultToPipelineRun(result, "test-ns").status?.conditions?.[0]?.status)
    ).toEqual(["false", "unknown"]);
  });

  it("should wrap user filter in parentheses and place type guard first", async () => {
    mockListResults.mockResolvedValueOnce({ results: [] });

    const caller = createCaller(mockContext);
    await caller.tektonResults.getPipelineRunResults({
      namespace: "test-ns",
      filter: "summary.status == 1 || summary.status == 2",
    });

    expect(mockListResults).toHaveBeenCalledWith({
      filter: "summary.type == 'tekton.dev/v1.PipelineRun' && (summary.status == 1 || summary.status == 2)",
      pageSize: 50,
      pageToken: undefined,
      orderBy: "create_time desc",
    });
  });

  it("should reject filter with disallowed characters", async () => {
    const caller = createCaller(mockContext);

    await expect(
      caller.tektonResults.getPipelineRunResults({
        namespace: "test-ns",
        filter: "summary.status == 1; DROP TABLE records",
      })
    ).rejects.toThrow();

    await expect(
      caller.tektonResults.getPipelineRunResults({
        namespace: "test-ns",
        filter: "summary.status == `1`",
      })
    ).rejects.toThrow();

    await expect(
      caller.tektonResults.getPipelineRunResults({
        namespace: "test-ns",
        filter: "annotations['foo'] == 'ba\\'z'",
      })
    ).rejects.toThrow();

    expect(mockListResults).not.toHaveBeenCalled();
  });

  it("should reject a scope-escape filter and never call listResults", async () => {
    const caller = createCaller(mockContext);

    await expect(
      caller.tektonResults.getPipelineRunResults({
        namespace: "test-ns",
        filter: ") || summary.type == 'tekton.dev/v1.TaskRun'",
      })
    ).rejects.toThrow();

    expect(mockListResults).not.toHaveBeenCalled();
  });

  it("should pass pageSize and pageToken to listResults", async () => {
    mockListResults.mockResolvedValueOnce({ results: [], next_page_token: "" });

    const caller = createCaller(mockContext);
    await caller.tektonResults.getPipelineRunResults({
      namespace: "test-ns",
      pageSize: 20,
      pageToken: "page-2-token",
    });

    expect(mockListResults).toHaveBeenCalledWith({
      filter: "summary.type == 'tekton.dev/v1.PipelineRun'",
      pageSize: 20,
      pageToken: "page-2-token",
      orderBy: "create_time desc",
    });
  });

  it("should return empty array when no results exist", async () => {
    mockListResults.mockResolvedValueOnce({ results: [] });

    const caller = createCaller(mockContext);
    const result = await caller.tektonResults.getPipelineRunResults({
      namespace: "test-ns",
    });

    expect(result.results).toEqual([]);
    expect(result.nextPageToken).toBeUndefined();
  });

  it("should handle undefined response gracefully", async () => {
    mockListResults.mockResolvedValueOnce({});

    const caller = createCaller(mockContext);
    const result = await caller.tektonResults.getPipelineRunResults({
      namespace: "test-ns",
    });

    expect(result.results).toEqual([]);
    expect(result.nextPageToken).toBeUndefined();
  });

  it("should return undefined nextPageToken when response has empty token", async () => {
    mockListResults.mockResolvedValueOnce({
      results: [],
      next_page_token: "",
    });

    const caller = createCaller(mockContext);
    const result = await caller.tektonResults.getPipelineRunResults({
      namespace: "test-ns",
    });

    expect(result.nextPageToken).toBeUndefined();
  });
});
