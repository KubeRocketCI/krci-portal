import { describe, expect, it } from "vitest";
import { customRunRecordsOutputSchema, taskRunRecordsOutputSchema } from "./schemas.js";

const metadata = { name: "run-1", namespace: "krci", uid: "uid-1" };

describe("taskRunRecordsOutputSchema", () => {
  it("accepts a step result, a task result and a param without a value", () => {
    const parsed = taskRunRecordsOutputSchema.safeParse({
      taskRuns: [
        {
          apiVersion: "tekton.dev/v1",
          kind: "TaskRun",
          metadata,
          spec: { params: [{ name: "p" }] },
          status: {
            podName: "pod-1",
            steps: [{ results: [{ name: "r" }] }],
            taskResults: [{ name: "t" }],
            results: [{ name: "u" }],
          },
        },
      ],
    });

    expect(parsed.success).toBe(true);
  });
});

describe("customRunRecordsOutputSchema", () => {
  it("accepts a param without a value", () => {
    const parsed = customRunRecordsOutputSchema.safeParse({
      customRuns: [
        { apiVersion: "tekton.dev/v1beta1", kind: "CustomRun", metadata, spec: { params: [{ name: "p" }] } },
      ],
    });

    expect(parsed.success).toBe(true);
  });
});
