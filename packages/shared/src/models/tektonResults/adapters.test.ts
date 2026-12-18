import { describe, expect, it } from "vitest";
import {
  normalizeHistoryPipelineRun,
  normalizeHistoryTaskRun,
  normalizeHistoryTaskRuns,
  normalizeHistoryCustomRun,
  normalizeResultToPipelineRun,
  resultStatusOf,
} from "./adapters.js";
import type { DecodedPipelineRun, DecodedTaskRun, TektonResult } from "./types.js";
import { tektonResultAnnotations } from "./annotations.js";
import { pipelineRunLabels } from "../k8s/groups/Tekton/PipelineRun/labels.js";
import { RESULT_ANNOTATIONS_KEY } from "../k8s/groups/Tekton/PipelineRun/utils/resultAnnotations/index.js";

// Realistic mock data matching real Tekton Results API responses

const mockDecodedPipelineRun: DecodedPipelineRun = {
  apiVersion: "tekton.dev/v1",
  kind: "PipelineRun",
  metadata: {
    name: "review-codemie-main-x77pc",
    namespace: "edp-delivery",
    uid: "abc-123-def-456",
    labels: {
      "app.edp.epam.com/pipelinetype": "review",
      "app.edp.epam.com/codebase": "codemie",
      "app.edp.epam.com/codebasebranch": "codemie-main",
      "tekton.dev/pipeline": "gitlab-poetry-fastapi-app-review",
    },
    annotations: {
      "app.edp.epam.com/git-branch": "main",
      "app.edp.epam.com/git-change-number": "2843",
      "app.edp.epam.com/git-change-url": "https://gitlab.example.com/merge_requests/2843",
      "app.edp.epam.com/git-author": "John_Doe",
      "app.edp.epam.com/git-avatar": "https://gitlab.example.com/avatar.png",
    },
    creationTimestamp: "2026-03-08T12:10:00Z",
    resourceVersion: "12345",
    generation: 1,
  },
  spec: {
    pipelineRef: { name: "gitlab-poetry-fastapi-app-review" },
    params: [
      { name: "git-source-url", value: "ssh://git@gitlab.example.com/codemie.git" },
      { name: "git-source-revision", value: "main" },
    ],
    workspaces: [{ name: "shared-workspace", emptyDir: {} }],
    serviceAccountName: "tekton",
  },
  status: {
    conditions: [
      {
        type: "Succeeded",
        status: "True",
        reason: "Completed",
        message: "Tasks Completed: 11, Skipped: 0",
        lastTransitionTime: "2026-03-08T12:25:00Z",
      },
    ],
    startTime: "2026-03-08T12:10:03Z",
    completionTime: "2026-03-08T12:25:00Z",
    pipelineSpec: {
      tasks: [
        {
          name: "report-pipeline-start-to-gitlab",
          taskRef: { name: "report-to-gitlab", kind: "Task" },
          params: [{ name: "PIPELINE_STATUS", value: "running" }],
        },
        {
          name: "fetch-repository",
          taskRef: { name: "git-clone", kind: "Task" },
          runAfter: ["report-pipeline-start-to-gitlab"],
        },
        {
          name: "sonar",
          taskRef: { name: "sonarqube-scanner", kind: "Task" },
          runAfter: ["fetch-repository"],
        },
      ],
      finally: [
        {
          name: "report-pipeline-end-to-gitlab",
          taskRef: { name: "report-to-gitlab", kind: "Task" },
        },
      ],
    },
    childReferences: [
      {
        kind: "TaskRun",
        name: "review-codemie-main-x77pc-report-pipeline-start-to-gitlab-pod",
        apiVersion: "tekton.dev/v1",
        pipelineTaskName: "report-pipeline-start-to-gitlab",
      },
      {
        kind: "TaskRun",
        name: "review-codemie-main-x77pc-fetch-repository-pod",
        apiVersion: "tekton.dev/v1",
        pipelineTaskName: "fetch-repository",
      },
    ],
    results: [
      { name: "IMAGES", value: "registry.example.com/codemie:latest" },
      { name: "COMMIT_SHA", value: "abc123def456" },
    ],
  },
};

const mockDecodedTaskRun: DecodedTaskRun = {
  apiVersion: "tekton.dev/v1",
  kind: "TaskRun",
  metadata: {
    name: "review-codemie-main-x77pc-report-pipeline-start-to-gitlab-pod",
    namespace: "edp-delivery",
    uid: "task-uid-001",
    labels: {
      "app.edp.epam.com/pipeline": "gitlab-poetry-fastapi-app-review",
      "app.edp.epam.com/pipelinetype": "review",
      "tekton.dev/pipelineRun": "review-codemie-main-x77pc",
      "tekton.dev/pipelineTask": "report-pipeline-start-to-gitlab",
    },
    annotations: {
      "results.tekton.dev/log": "edp-delivery/results/abc-123/logs/log-uid-001",
    },
    creationTimestamp: "2026-03-08T12:10:05Z",
  },
  spec: {
    params: [{ name: "PIPELINE_STATUS", value: "running" }],
    taskRef: { name: "report-to-gitlab", kind: "Task" },
    serviceAccountName: "tekton",
  },
  status: {
    podName: "review-codemie-main-x77pc-report-pipeline-start-to-gitlab-pod",
    conditions: [
      {
        type: "Succeeded",
        status: "True",
        reason: "Succeeded",
        message: "All Steps have completed executing",
        lastTransitionTime: "2026-03-08T12:11:16Z",
      },
    ],
    steps: [
      {
        name: "set-status",
        container: "step-set-status",
        imageID: "docker.io/curlimages/curl@sha256:abc123",
        terminated: {
          exitCode: 0,
          reason: "Completed",
          startedAt: "2026-03-08T12:10:56Z",
          finishedAt: "2026-03-08T12:11:16Z",
          containerID: "containerd://xyz789",
        },
      },
    ],
    startTime: "2026-03-08T12:10:56Z",
    completionTime: "2026-03-08T12:11:16Z",
    taskResults: [{ name: "REPORT_STATUS", value: "success" }],
    taskSpec: {
      steps: [
        {
          name: "set-status",
          image: "curlimages/curl:latest",
          script: '#!/bin/sh\ncurl -X POST "$GITLAB_URL"',
        },
      ],
    },
  },
};

const mockDecodedTaskRunSonar: DecodedTaskRun = {
  apiVersion: "tekton.dev/v1",
  kind: "TaskRun",
  metadata: {
    name: "review-codemie-main-x77pc-sonar-pod",
    namespace: "edp-delivery",
    uid: "task-uid-002",
    labels: {
      "app.edp.epam.com/pipeline": "gitlab-poetry-fastapi-app-review",
      "app.edp.epam.com/pipelinetype": "review",
      "tekton.dev/pipelineRun": "review-codemie-main-x77pc",
      "tekton.dev/pipelineTask": "sonar",
    },
    creationTimestamp: "2026-03-08T12:15:00Z",
  },
  spec: {
    taskRef: { name: "sonarqube-scanner", kind: "Task" },
  },
  status: {
    podName: "review-codemie-main-x77pc-sonar-pod",
    conditions: [
      {
        type: "Succeeded",
        status: "True",
        reason: "Succeeded",
      },
    ],
    steps: [
      {
        name: "prepare-project",
        container: "step-prepare-project",
        terminated: { exitCode: 0, reason: "Completed" },
      },
      {
        name: "prepare-sonar-project-properties",
        container: "step-prepare-sonar-project-properties",
        terminated: { exitCode: 0, reason: "Completed" },
      },
      {
        name: "sonar-scanner",
        container: "step-sonar-scanner",
        terminated: { exitCode: 0, reason: "Completed" },
      },
    ],
    startTime: "2026-03-08T12:15:00Z",
    completionTime: "2026-03-08T12:18:30Z",
  },
};

describe("normalizeHistoryPipelineRun", () => {
  it("should normalize a decoded PipelineRun to K8s PipelineRun type", () => {
    const result = normalizeHistoryPipelineRun(mockDecodedPipelineRun);

    expect(result.apiVersion).toBe("tekton.dev/v1");
    expect(result.kind).toBe("PipelineRun");
    expect(result.metadata.name).toBe("review-codemie-main-x77pc");
    expect(result.metadata.namespace).toBe("edp-delivery");
    expect(result.metadata.uid).toBe("abc-123-def-456");
    expect(result.metadata.creationTimestamp).toBe("2026-03-08T12:10:00Z");
  });

  it("should preserve labels including required pipelineType", () => {
    const result = normalizeHistoryPipelineRun(mockDecodedPipelineRun);

    expect(result.metadata.labels["app.edp.epam.com/pipelinetype"]).toBe("review");
    expect(result.metadata.labels["app.edp.epam.com/codebase"]).toBe("codemie");
    expect(result.metadata.labels["tekton.dev/pipeline"]).toBe("gitlab-poetry-fastapi-app-review");
  });

  it("should preserve annotations for git metadata", () => {
    const result = normalizeHistoryPipelineRun(mockDecodedPipelineRun);

    expect(result.metadata.annotations?.["app.edp.epam.com/git-branch"]).toBe("main");
    expect(result.metadata.annotations?.["app.edp.epam.com/git-change-number"]).toBe("2843");
    expect(result.metadata.annotations?.["app.edp.epam.com/git-author"]).toBe("John_Doe");
  });

  it("should lowercase condition reasons to match K8s enum", () => {
    const result = normalizeHistoryPipelineRun(mockDecodedPipelineRun);

    expect(result.status?.conditions?.[0]?.reason).toBe("completed");
    expect(result.status?.conditions?.[0]?.status).toBe("True");
    expect(result.status?.conditions?.[0]?.type).toBe("Succeeded");
  });

  it("should preserve status timing fields", () => {
    const result = normalizeHistoryPipelineRun(mockDecodedPipelineRun);

    expect(result.status?.startTime).toBe("2026-03-08T12:10:03Z");
    expect(result.status?.completionTime).toBe("2026-03-08T12:25:00Z");
  });

  it("should preserve pipelineSpec with tasks and finally", () => {
    const result = normalizeHistoryPipelineRun(mockDecodedPipelineRun);

    expect(result.status?.pipelineSpec?.tasks).toHaveLength(3);
    expect(result.status?.pipelineSpec?.tasks?.[0]?.name).toBe("report-pipeline-start-to-gitlab");
    expect(result.status?.pipelineSpec?.tasks?.[1]?.runAfter).toEqual(["report-pipeline-start-to-gitlab"]);
    expect(result.status?.pipelineSpec?.finally).toHaveLength(1);
  });

  it("should preserve childReferences", () => {
    const result = normalizeHistoryPipelineRun(mockDecodedPipelineRun);

    expect(result.status?.childReferences).toHaveLength(2);
    expect(result.status?.childReferences?.[0]?.pipelineTaskName).toBe("report-pipeline-start-to-gitlab");
  });

  it("should preserve status.results", () => {
    const result = normalizeHistoryPipelineRun(mockDecodedPipelineRun);

    expect(result.status?.results).toHaveLength(2);
    expect(result.status?.results?.[0]?.name).toBe("IMAGES");
    expect(result.status?.results?.[0]?.value).toBe("registry.example.com/codemie:latest");
    expect(result.status?.results?.[1]?.name).toBe("COMMIT_SHA");
  });

  it("should handle missing status.results gracefully", () => {
    const decoded: DecodedPipelineRun = {
      ...mockDecodedPipelineRun,
      status: {
        ...mockDecodedPipelineRun.status,
        results: undefined,
      },
    };

    const result = normalizeHistoryPipelineRun(decoded);
    expect(result.status?.results).toBeUndefined();
  });

  it("should preserve spec fields", () => {
    const result = normalizeHistoryPipelineRun(mockDecodedPipelineRun);

    expect(result.spec.pipelineRef?.name).toBe("gitlab-poetry-fastapi-app-review");
    expect(result.spec.params).toHaveLength(2);
  });

  it("should preserve scheduling/timeout spec fields needed for rerun signature", () => {
    const decoded: DecodedPipelineRun = {
      ...mockDecodedPipelineRun,
      spec: {
        ...mockDecodedPipelineRun.spec,
        podTemplate: {
          nodeSelector: { "kubernetes.io/os": "linux" },
        },
        taskRunTemplate: {
          serviceAccountName: "tekton",
          podTemplate: {
            tolerations: [{ effect: "NoSchedule", key: "workload", operator: "Equal", value: "tekton" }],
          },
        },
        taskRunSpecs: [
          {
            pipelineTaskName: "sonar",
            serviceAccountName: "sonar-sa",
            podTemplate: { nodeSelector: { "node-type": "sonar" } },
          },
        ],
        timeouts: { pipeline: "1h0m0s", tasks: "30m", finally: "5m" },
      },
    };

    const result = normalizeHistoryPipelineRun(decoded);

    expect(result.spec.podTemplate?.nodeSelector?.["kubernetes.io/os"]).toBe("linux");

    expect(result.spec.taskRunTemplate?.serviceAccountName).toBe("tekton");
    expect(result.spec.taskRunTemplate?.podTemplate?.tolerations).toHaveLength(1);
    expect(result.spec.taskRunTemplate?.podTemplate?.tolerations?.[0]?.key).toBe("workload");

    expect(result.spec.taskRunSpecs).toHaveLength(1);
    expect(result.spec.taskRunSpecs?.[0]?.pipelineTaskName).toBe("sonar");
    // taskRunSpecs entry passes through by reference; runtime field names follow Tekton v1
    // (serviceAccountName/podTemplate), not the stale v1beta1 names in taskRunSpecSchema.
    const taskRunSpecRuntime = result.spec.taskRunSpecs?.[0] as unknown as {
      serviceAccountName?: string;
      podTemplate?: { nodeSelector?: Record<string, string> };
    };
    expect(taskRunSpecRuntime.serviceAccountName).toBe("sonar-sa");
    expect(taskRunSpecRuntime.podTemplate?.nodeSelector?.["node-type"]).toBe("sonar");

    expect(result.spec.timeouts?.pipeline).toBe("1h0m0s");
    expect(result.spec.timeouts?.tasks).toBe("30m");
    expect(result.spec.timeouts?.finally).toBe("5m");
  });

  it("should preserve spec.pipelineSpec for archived inline pipelines", () => {
    const decoded: DecodedPipelineRun = {
      ...mockDecodedPipelineRun,
      spec: {
        ...mockDecodedPipelineRun.spec,
        pipelineSpec: {
          tasks: [{ name: "inline-only-task", taskRef: { name: "git-clone", kind: "Task" } }],
        },
      },
      status: {
        ...mockDecodedPipelineRun.status,
        pipelineSpec: undefined,
      },
    };

    const result = normalizeHistoryPipelineRun(decoded);

    expect(result.spec.pipelineSpec?.tasks).toHaveLength(1);
    expect(result.spec.pipelineSpec?.tasks?.[0]?.name).toBe("inline-only-task");
  });

  it("should use startTime as fallback for missing creationTimestamp", () => {
    const decoded: DecodedPipelineRun = {
      ...mockDecodedPipelineRun,
      metadata: {
        ...mockDecodedPipelineRun.metadata,
        creationTimestamp: undefined,
      },
    };

    const result = normalizeHistoryPipelineRun(decoded);
    expect(result.metadata.creationTimestamp).toBe("2026-03-08T12:10:03Z");
  });

  it("should handle missing labels gracefully", () => {
    const decoded: DecodedPipelineRun = {
      ...mockDecodedPipelineRun,
      metadata: {
        ...mockDecodedPipelineRun.metadata,
        labels: undefined,
      },
    };

    const result = normalizeHistoryPipelineRun(decoded);
    expect(result.metadata.labels).toEqual({});
  });

  it("should handle missing annotations gracefully", () => {
    const decoded: DecodedPipelineRun = {
      ...mockDecodedPipelineRun,
      metadata: {
        ...mockDecodedPipelineRun.metadata,
        annotations: undefined,
      },
    };

    const result = normalizeHistoryPipelineRun(decoded);
    expect(result.metadata.annotations).toEqual({
      [tektonResultAnnotations.historySource]: "true",
    });
  });

  it("should set historySource annotation to true", () => {
    const result = normalizeHistoryPipelineRun(mockDecodedPipelineRun);

    expect(result.metadata.annotations?.[tektonResultAnnotations.historySource]).toBe("true");
  });
});

describe("normalizeHistoryTaskRun", () => {
  it("should normalize a decoded TaskRun to K8s TaskRun type", () => {
    const result = normalizeHistoryTaskRun(mockDecodedTaskRun);

    expect(result.apiVersion).toBe("tekton.dev/v1");
    expect(result.kind).toBe("TaskRun");
    expect(result.metadata.name).toBe("review-codemie-main-x77pc-report-pipeline-start-to-gitlab-pod");
    expect(result.metadata.namespace).toBe("edp-delivery");
    expect(result.metadata.uid).toBe("task-uid-001");
  });

  it("should preserve required TaskRun labels", () => {
    const result = normalizeHistoryTaskRun(mockDecodedTaskRun);

    expect(result.metadata.labels["app.edp.epam.com/pipeline"]).toBe("gitlab-poetry-fastapi-app-review");
    expect(result.metadata.labels["app.edp.epam.com/pipelinetype"]).toBe("review");
    expect(result.metadata.labels["tekton.dev/pipelineRun"]).toBe("review-codemie-main-x77pc");
    expect(result.metadata.labels["tekton.dev/pipelineTask"]).toBe("report-pipeline-start-to-gitlab");
  });

  it("should preserve status.podName (required field)", () => {
    const result = normalizeHistoryTaskRun(mockDecodedTaskRun);

    expect(result.status?.podName).toBe("review-codemie-main-x77pc-report-pipeline-start-to-gitlab-pod");
  });

  it("should preserve step details with terminated state", () => {
    const result = normalizeHistoryTaskRun(mockDecodedTaskRun);

    expect(result.status?.steps).toHaveLength(1);
    expect(result.status?.steps?.[0]?.name).toBe("set-status");
    expect(result.status?.steps?.[0]?.container).toBe("step-set-status");
    expect(result.status?.steps?.[0]?.terminated?.exitCode).toBe(0);
  });

  it("should preserve timing fields", () => {
    const result = normalizeHistoryTaskRun(mockDecodedTaskRun);

    expect(result.status?.startTime).toBe("2026-03-08T12:10:56Z");
    expect(result.status?.completionTime).toBe("2026-03-08T12:11:16Z");
  });

  it("should preserve taskResults", () => {
    const result = normalizeHistoryTaskRun(mockDecodedTaskRun);

    expect(result.status?.taskResults).toHaveLength(1);
    expect(result.status?.taskResults?.[0]?.name).toBe("REPORT_STATUS");
    expect(result.status?.taskResults?.[0]?.value).toBe("success");
  });

  it("should lowercase condition reasons", () => {
    const result = normalizeHistoryTaskRun(mockDecodedTaskRun);

    expect(result.status?.conditions?.[0]?.reason).toBe("succeeded");
    expect(result.status?.conditions?.[0]?.status).toBe("True");
  });

  it("should preserve spec fields", () => {
    const result = normalizeHistoryTaskRun(mockDecodedTaskRun);

    expect(result.spec.taskRef?.name).toBe("report-to-gitlab");
    expect(result.spec.params).toHaveLength(1);
  });
});

describe("normalizeHistoryTaskRuns", () => {
  it("should normalize multiple decoded TaskRuns", () => {
    const results = normalizeHistoryTaskRuns([mockDecodedTaskRun, mockDecodedTaskRunSonar]);

    expect(results).toHaveLength(2);
    expect(results[0].metadata.name).toBe("review-codemie-main-x77pc-report-pipeline-start-to-gitlab-pod");
    expect(results[1].metadata.name).toBe("review-codemie-main-x77pc-sonar-pod");
  });

  it("should preserve multi-step task data", () => {
    const results = normalizeHistoryTaskRuns([mockDecodedTaskRunSonar]);

    expect(results[0].status?.steps).toHaveLength(3);
    expect(results[0].status?.steps?.[0]?.name).toBe("prepare-project");
    expect(results[0].status?.steps?.[1]?.name).toBe("prepare-sonar-project-properties");
    expect(results[0].status?.steps?.[2]?.name).toBe("sonar-scanner");
  });

  it("should handle empty array", () => {
    const results = normalizeHistoryTaskRuns([]);
    expect(results).toEqual([]);
  });

  it("should handle TaskRun with missing optional fields", () => {
    const minimal: DecodedTaskRun = {
      apiVersion: "tekton.dev/v1",
      kind: "TaskRun",
      metadata: {
        name: "minimal-taskrun",
        namespace: "default",
        uid: "minimal-uid",
      },
      spec: {},
      status: {
        podName: "minimal-pod",
      },
    };

    const results = normalizeHistoryTaskRuns([minimal]);

    expect(results).toHaveLength(1);
    expect(results[0].metadata.name).toBe("minimal-taskrun");
    expect(results[0].status?.podName).toBe("minimal-pod");
    expect(results[0].metadata.labels).toEqual({});
    expect(results[0].status?.steps).toBeUndefined();
    expect(results[0].status?.conditions).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// normalizeResultToPipelineRun
// ---------------------------------------------------------------------------

const mockTektonResult: TektonResult = {
  uid: "result-uid-001",
  name: "edp-delivery/results/result-uid-001",
  create_time: "2026-03-10T10:00:00Z",
  update_time: "2026-03-10T10:15:00Z",
  summary: {
    record: "edp-delivery/results/result-uid-001/records/record-uid-001",
    type: "tekton.dev/v1.PipelineRun",
    status: "SUCCESS",
    start_time: "2026-03-10T10:00:01Z",
    end_time: "2026-03-10T10:14:50Z",
  },
  annotations: {
    [tektonResultAnnotations.objectMetadataName]: "review-codemie-main-abc12",
    [tektonResultAnnotations.pipeline]: "gitlab-poetry-fastapi-app-review",
    [tektonResultAnnotations.codebase]: "codemie",
    [tektonResultAnnotations.pipelineType]: "review",
    [tektonResultAnnotations.gitBranch]: "main",
    [tektonResultAnnotations.gitAuthor]: "John_Doe",
    [tektonResultAnnotations.gitAvatar]: "https://gitlab.example.com/avatar.png",
    [tektonResultAnnotations.gitChangeNumber]: "2843",
    [tektonResultAnnotations.gitChangeUrl]: "https://gitlab.example.com/merge_requests/2843",
    [tektonResultAnnotations.gitTargetBranch]: "develop",
    [tektonResultAnnotations.gitCommitSha]: "4f1c2e9d0b7a3c5e",
  },
};

describe("resultStatusOf", () => {
  const summary = mockTektonResult.summary!;

  it.each(["SUCCESS", "FAILURE", "TIMEOUT", "CANCELLED"] as const)(
    "keeps %s with and without an end time",
    (status) => {
      expect(resultStatusOf({ ...summary, status })).toBe(status);
      expect(resultStatusOf({ ...summary, status, end_time: undefined })).toBe(status);
    }
  );

  it("gives FAILURE for UNKNOWN with an end time", () => {
    expect(resultStatusOf({ ...summary, status: "UNKNOWN" })).toBe("FAILURE");
  });

  it("gives FAILURE for a summary with no status key and an end time, as the API sends UNKNOWN", () => {
    const { record, type, start_time, end_time } = summary;

    expect(resultStatusOf({ record, type, start_time, end_time })).toBe("FAILURE");
  });

  it.each([undefined, "", "1970-01-01T00:00:00Z", "not a time"])("keeps UNKNOWN for the end time %o", (end_time) => {
    expect(resultStatusOf({ ...summary, status: "UNKNOWN", end_time })).toBe("UNKNOWN");
  });

  it("gives UNKNOWN for a Result with no summary", () => {
    expect(resultStatusOf(undefined)).toBe("UNKNOWN");
  });

  it.each(["SKIPPED", "UNRECOGNIZED"])(
    "keeps the status %s, which is not in the enum, with an end time: the FAILURE clause does not select it",
    (status) => {
      const newer = { ...summary, status } as unknown as TektonResult["summary"];

      expect(resultStatusOf(newer)).toBe(status);
      expect(
        normalizeResultToPipelineRun({ ...mockTektonResult, summary: newer }, "edp-delivery").status?.conditions?.[0]
          ?.status
      ).toBe("unknown");
    }
  );
});

describe("normalizeResultToPipelineRun", () => {
  it("should map SUCCESS status to succeeded condition", () => {
    const result = normalizeResultToPipelineRun(mockTektonResult, "edp-delivery");

    expect(result.status?.conditions?.[0]).toEqual(
      expect.objectContaining({
        type: "Succeeded",
        status: "true",
        reason: "succeeded",
      })
    );
  });

  it("should map FAILURE status to failed condition", () => {
    const failedResult: TektonResult = {
      ...mockTektonResult,
      summary: { ...mockTektonResult.summary!, status: "FAILURE" },
    };
    const result = normalizeResultToPipelineRun(failedResult, "edp-delivery");

    expect(result.status?.conditions?.[0]).toEqual(
      expect.objectContaining({
        status: "false",
        reason: "failed",
      })
    );
  });

  it("should map TIMEOUT status to pipelineruntimeout condition", () => {
    const timeoutResult: TektonResult = {
      ...mockTektonResult,
      summary: { ...mockTektonResult.summary!, status: "TIMEOUT" },
    };
    const result = normalizeResultToPipelineRun(timeoutResult, "edp-delivery");

    expect(result.status?.conditions?.[0]).toEqual(
      expect.objectContaining({
        status: "false",
        reason: "pipelineruntimeout",
      })
    );
  });

  it("should map CANCELLED status to cancelled condition", () => {
    const cancelledResult: TektonResult = {
      ...mockTektonResult,
      summary: { ...mockTektonResult.summary!, status: "CANCELLED" },
    };
    const result = normalizeResultToPipelineRun(cancelledResult, "edp-delivery");

    expect(result.status?.conditions?.[0]).toEqual(
      expect.objectContaining({
        status: "false",
        reason: "cancelled",
      })
    );
  });

  it("should map UNKNOWN status with an end time to failed condition", () => {
    const endedResult: TektonResult = {
      ...mockTektonResult,
      summary: { ...mockTektonResult.summary!, status: "UNKNOWN" },
    };
    const result = normalizeResultToPipelineRun(endedResult, "edp-delivery");

    expect(result.status?.conditions?.[0]).toEqual(
      expect.objectContaining({
        status: "false",
        reason: "failed",
      })
    );
  });

  it("should render UNKNOWN status with no end time as a terminal, neutral condition (never running)", () => {
    const unknownResult: TektonResult = {
      ...mockTektonResult,
      summary: { ...mockTektonResult.summary!, status: "UNKNOWN", end_time: undefined },
    };
    const result = normalizeResultToPipelineRun(unknownResult, "edp-delivery");

    // Archived Results are terminal; an unfinalized summary must not spin as "Running".
    expect(result.status?.conditions?.[0]?.status).toBe("unknown");
    expect(result.status?.conditions?.[0]?.reason).toBeUndefined();
  });

  describe("run interval resolution across watcher versions", () => {
    it("should prefer summary timestamps when the watcher populated both (>= v0.20.0)", () => {
      const result = normalizeResultToPipelineRun(mockTektonResult, "edp-delivery");

      expect(result.status?.startTime).toBe("2026-03-10T10:00:01Z");
      expect(result.status?.completionTime).toBe("2026-03-10T10:14:50Z");
    });

    it("should fall back to row timestamps when both summary fields are null (< v0.20.0)", () => {
      const legacyRow: TektonResult = {
        ...mockTektonResult,
        summary: { ...mockTektonResult.summary!, start_time: undefined, end_time: undefined, status: "FAILURE" },
      };
      const result = normalizeResultToPipelineRun(legacyRow, "edp-delivery");

      expect(result.status?.startTime).toBe("2026-03-10T10:00:00Z");
      expect(result.status?.completionTime).toBe("2026-03-10T10:15:00Z");
    });

    it("should mix sources per field: real end_time with create_time as start (< v0.20.0 success)", () => {
      // The old watcher set end_time for SUCCESS runs (ConditionSucceeded was True)
      // but never start_time (ConditionReady is unset on batch resources).
      const legacySuccess: TektonResult = {
        ...mockTektonResult,
        summary: { ...mockTektonResult.summary!, start_time: undefined, status: "SUCCESS" },
      };
      const result = normalizeResultToPipelineRun(legacySuccess, "edp-delivery");

      expect(result.status?.startTime).toBe("2026-03-10T10:00:00Z");
      expect(result.status?.completionTime).toBe("2026-03-10T10:14:50Z");
    });

    it("should bound completionTime to update_time for UNKNOWN status without end_time", () => {
      const unfinalized: TektonResult = {
        ...mockTektonResult,
        summary: { ...mockTektonResult.summary!, end_time: undefined, status: "UNKNOWN" },
      };
      const result = normalizeResultToPipelineRun(unfinalized, "edp-delivery");

      // Terminal-but-unfinalized runs still get a completion time (the "Running forever" bug).
      expect(result.status?.completionTime).toBe("2026-03-10T10:15:00Z");
    });

    it("should fall back to the row pair when mixed sources invert the interval", () => {
      // Archived after completion: create_time (10:20) is later than the watcher's
      // end_time (10:14:50), which would render a negative duration.
      const archivedLate: TektonResult = {
        ...mockTektonResult,
        create_time: "2026-03-10T10:20:00Z",
        update_time: "2026-03-10T10:20:05Z",
        summary: { ...mockTektonResult.summary!, start_time: undefined, status: "SUCCESS" },
      };
      const result = normalizeResultToPipelineRun(archivedLate, "edp-delivery");

      expect(result.status?.startTime).toBe("2026-03-10T10:20:00Z");
      expect(result.status?.completionTime).toBe("2026-03-10T10:20:05Z");
    });

    it("should not invert when only the summary pair is present and ordered", () => {
      const result = normalizeResultToPipelineRun(mockTektonResult, "edp-delivery");
      const start = Date.parse(result.status!.startTime!);
      const end = Date.parse(result.status!.completionTime!);

      expect(end).toBeGreaterThanOrEqual(start);
    });

    it("should tolerate unparseable summary timestamps without inverting", () => {
      const malformed: TektonResult = {
        ...mockTektonResult,
        summary: { ...mockTektonResult.summary!, start_time: "not-a-timestamp" },
      };
      const result = normalizeResultToPipelineRun(malformed, "edp-delivery");

      // No epoch to compare against, so the value passes through untouched rather
      // than silently discarding the (valid) end_time.
      expect(result.status?.startTime).toBe("not-a-timestamp");
      expect(result.status?.completionTime).toBe("2026-03-10T10:14:50Z");
    });
  });

  it("should fallback to uid when objectMetadataName annotation is missing", () => {
    const noNameAnnotation: TektonResult = {
      ...mockTektonResult,
      annotations: {
        ...mockTektonResult.annotations,
        [tektonResultAnnotations.objectMetadataName]: undefined,
      } as TektonResult["annotations"],
    };
    const result = normalizeResultToPipelineRun(noNameAnnotation, "edp-delivery");

    expect(result.metadata.name).toBe("result-uid-001");
  });

  it("should use objectMetadataName annotation as name when available", () => {
    const result = normalizeResultToPipelineRun(mockTektonResult, "edp-delivery");

    expect(result.metadata.name).toBe("review-codemie-main-abc12");
  });

  it("should populate git annotations in resultAnnotations", () => {
    const result = normalizeResultToPipelineRun(mockTektonResult, "edp-delivery");

    const resultAnnotations = JSON.parse(result.metadata.annotations?.[RESULT_ANNOTATIONS_KEY] ?? "{}");
    expect(resultAnnotations[tektonResultAnnotations.gitBranch]).toBe("main");
    expect(resultAnnotations[tektonResultAnnotations.gitAuthor]).toBe("John_Doe");
    expect(resultAnnotations[tektonResultAnnotations.gitAvatar]).toBe("https://gitlab.example.com/avatar.png");
    expect(resultAnnotations[tektonResultAnnotations.gitChangeNumber]).toBe("2843");
    expect(resultAnnotations[tektonResultAnnotations.gitChangeUrl]).toBe(
      "https://gitlab.example.com/merge_requests/2843"
    );
    expect(resultAnnotations[tektonResultAnnotations.gitTargetBranch]).toBe("develop");
    expect(resultAnnotations[tektonResultAnnotations.gitCommitSha]).toBe("4f1c2e9d0b7a3c5e");
  });

  it("should set historySource annotation to true", () => {
    const result = normalizeResultToPipelineRun(mockTektonResult, "edp-delivery");

    expect(result.metadata.annotations?.[tektonResultAnnotations.historySource]).toBe("true");
  });

  it("should populate codebase and pipelineType labels", () => {
    const result = normalizeResultToPipelineRun(mockTektonResult, "edp-delivery");

    expect(result.metadata.labels[pipelineRunLabels.codebase]).toBe("codemie");
    expect(result.metadata.labels[pipelineRunLabels.pipelineType]).toBe("review");
  });

  it("should omit labels when corresponding annotations are missing", () => {
    const noLabels: TektonResult = {
      ...mockTektonResult,
      annotations: {
        [tektonResultAnnotations.objectMetadataName]: "some-run",
        [tektonResultAnnotations.pipeline]: "some-pipeline",
      },
    };
    const result = normalizeResultToPipelineRun(noLabels, "edp-delivery");

    expect(result.metadata.labels[pipelineRunLabels.codebase]).toBeUndefined();
    expect(result.metadata.labels[pipelineRunLabels.pipelineType]).toBeUndefined();
  });

  it("gives a deploy Result its cdpipeline and cdstage labels, and no other label", () => {
    const deploy: TektonResult = {
      ...mockTektonResult,
      annotations: {
        [tektonResultAnnotations.objectMetadataName]: "deploy-demo-dev-x7k2p",
        [tektonResultAnnotations.pipelineType]: "deploy",
        "app.edp.epam.com/cdpipeline": "demo",
        "app.edp.epam.com/cdstage": "demo-dev",
      },
    };

    expect(normalizeResultToPipelineRun(deploy, "edp-delivery").metadata.labels).toEqual({
      "app.edp.epam.com/pipelinetype": "deploy",
      "app.edp.epam.com/cdpipeline": "demo",
      "app.edp.epam.com/cdstage": "demo-dev",
    });
  });

  it("gives a Result that carries the AutoDeploy annotation the cdstagedeploy label", () => {
    const autoDeploy: TektonResult = {
      ...mockTektonResult,
      annotations: {
        [tektonResultAnnotations.objectMetadataName]: "deploy-demo-dev-x7k2p",
        "app.edp.epam.com/cdstagedeploy": "demo-dev-x1",
      },
    };

    expect(normalizeResultToPipelineRun(autoDeploy, "edp-delivery").metadata.labels).toEqual({
      "app.edp.epam.com/cdstagedeploy": "demo-dev-x1",
    });
  });

  it("keeps the patchset number of a Gerrit Result in resultAnnotations", () => {
    const gerrit: TektonResult = {
      ...mockTektonResult,
      annotations: { ...mockTektonResult.annotations, "app.edp.epam.com/git-patchset-number": "3" },
    };

    const result = normalizeResultToPipelineRun(gerrit, "edp-delivery");

    expect(JSON.parse(result.metadata.annotations?.[RESULT_ANNOTATIONS_KEY] ?? "{}")).toMatchObject({
      "app.edp.epam.com/git-patchset-number": "3",
    });
  });

  it("should set pipelineRef from pipeline annotation", () => {
    const result = normalizeResultToPipelineRun(mockTektonResult, "edp-delivery");

    expect(result.spec.pipelineRef?.name).toBe("gitlab-poetry-fastapi-app-review");
  });

  it("should set pipelineRef to undefined when pipeline annotation is missing", () => {
    const noPipeline: TektonResult = {
      ...mockTektonResult,
      annotations: {},
    };
    const result = normalizeResultToPipelineRun(noPipeline, "edp-delivery");

    expect(result.spec.pipelineRef).toBeUndefined();
  });

  it("should set metadata.namespace from the provided namespace argument", () => {
    const result = normalizeResultToPipelineRun(mockTektonResult, "custom-ns");

    expect(result.metadata.namespace).toBe("custom-ns");
  });

  it("should set metadata.uid from result.uid", () => {
    const result = normalizeResultToPipelineRun(mockTektonResult, "edp-delivery");

    expect(result.metadata.uid).toBe("result-uid-001");
  });

  it("should set creationTimestamp from create_time", () => {
    const result = normalizeResultToPipelineRun(mockTektonResult, "edp-delivery");

    expect(result.metadata.creationTimestamp).toBe("2026-03-10T10:00:00Z");
  });

  it("should handle result with no annotations gracefully", () => {
    const noAnnotations: TektonResult = {
      ...mockTektonResult,
      annotations: undefined,
    };
    const result = normalizeResultToPipelineRun(noAnnotations, "edp-delivery");

    expect(result.metadata.name).toBe("result-uid-001");
    expect(result.spec.pipelineRef).toBeUndefined();
    expect(result.metadata.labels).toEqual({});
  });

  it("should handle result with no summary gracefully", () => {
    const noSummary: TektonResult = {
      ...mockTektonResult,
      summary: undefined,
    };
    const result = normalizeResultToPipelineRun(noSummary, "edp-delivery");

    expect(result.status?.conditions?.[0]?.status).toBe("unknown");
    expect(result.status?.conditions?.[0]?.reason).toBeUndefined();
    expect(result.status?.completionTime).toBe("2026-03-10T10:15:00Z");
  });

  it("should ignore non-string annotation values via type guard", () => {
    const mixedAnnotations: TektonResult = {
      ...mockTektonResult,
      annotations: {
        [tektonResultAnnotations.objectMetadataName]: "valid-name",
        [tektonResultAnnotations.pipeline]: 42,
        [tektonResultAnnotations.codebase]: true,
        [tektonResultAnnotations.gitBranch]: null,
      } as unknown as TektonResult["annotations"],
    };
    const result = normalizeResultToPipelineRun(mixedAnnotations, "edp-delivery");

    expect(result.metadata.name).toBe("valid-name");
    expect(result.spec.pipelineRef).toBeUndefined();
    expect(result.metadata.labels[pipelineRunLabels.codebase]).toBeUndefined();
  });
});

describe("normalizeHistoryCustomRun", () => {
  it("stamps the history annotation, keeps labels, and lowercases the reason", () => {
    const result = normalizeHistoryCustomRun({
      apiVersion: "tekton.dev/v1beta1",
      kind: "CustomRun",
      metadata: {
        name: "run-1-approve",
        namespace: "krci",
        uid: "cr-uid",
        labels: { "tekton.dev/pipelineTask": "approve" },
      },
      spec: { customRef: { apiVersion: "edp.epam.com/v1alpha1", kind: "ApprovalTask", name: "approve" } },
      status: {
        conditions: [{ type: "Succeeded", status: "True", reason: "Approved" }],
        startTime: "2026-09-06T18:00:00Z",
        completionTime: "2026-09-06T18:00:05Z",
      },
    });

    expect(result.metadata.annotations?.[tektonResultAnnotations.historySource]).toBe("true");
    expect(result.metadata.labels?.["tekton.dev/pipelineTask"]).toBe("approve");
    expect(result.status?.conditions?.[0]?.reason).toBe("approved");
    expect(result.status?.completionTime).toBe("2026-09-06T18:00:05Z");
  });

  it("leaves status undefined when the record has none", () => {
    const result = normalizeHistoryCustomRun({
      apiVersion: "tekton.dev/v1beta1",
      kind: "CustomRun",
      metadata: { name: "run-1-approve", namespace: "krci", uid: "cr-uid" },
      spec: {},
    });

    expect(result.status).toBeUndefined();
    expect(result.metadata.creationTimestamp).toBe("");
  });
});
