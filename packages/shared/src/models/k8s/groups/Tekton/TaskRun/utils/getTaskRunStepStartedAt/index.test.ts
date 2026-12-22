import { describe, expect, it } from "vitest";
import { TaskRunStepState } from "../../types.js";
import { getTaskRunStepStartedAt } from "./index.js";

const CONTAINERS_STARTED_AT = "2025-01-01T00:00:00Z";
const INIT_FINISHED_AT = "2025-01-01T00:00:31Z";
const TEST_FINISHED_AT = "2025-01-01T00:05:49Z";

const terminated = (name: string, startedAt: string, finishedAt: string, reason = "Completed") =>
  ({ name, terminated: { reason, containerID: `containerd://${name}`, startedAt, finishedAt } }) as TaskRunStepState;
const running = (name: string, startedAt = CONTAINERS_STARTED_AT) =>
  ({ name, running: { startedAt } }) as TaskRunStepState;
const waiting = (name: string) => ({ name, waiting: { reason: "PodInitializing" } }) as unknown as TaskRunStepState;

const stopped = (name: string, startedAt: string, imageID?: string) =>
  ({
    name,
    imageID,
    terminated: { reason: "TaskRunCancelled", startedAt, finishedAt: TEST_FINISHED_AT },
  }) as unknown as TaskRunStepState;
const IMAGE_ID = "docker.io/library/alpine@sha256:abc123";

const init = terminated("init", CONTAINERS_STARTED_AT, INIT_FINISHED_AT);

describe("getTaskRunStepStartedAt", () => {
  it("starts a running step at the end of the previous step", () => {
    const steps = [init, terminated("test", INIT_FINISHED_AT, TEST_FINISHED_AT), running("build")];

    expect(getTaskRunStepStartedAt(steps, "build")).toBe(TEST_FINISHED_AT);
  });

  it("starts a running first step at its container start", () => {
    expect(getTaskRunStepStartedAt([running("init"), running("test")], "init")).toBe(CONTAINERS_STARTED_AT);
  });

  it("starts a running first step at the last container start", () => {
    const steps = [running("init"), running("test", "2025-01-01T00:01:01Z"), running("build", "2025-01-01T00:01:00Z")];

    expect(getTaskRunStepStartedAt(steps, "init")).toBe("2025-01-01T00:01:01Z");
  });

  it("has no start time for the first step while a container of another step waits", () => {
    expect(getTaskRunStepStartedAt([running("init"), waiting("test")], "init")).toBe("");
  });

  it("starts a stopped first step at the last container start", () => {
    const steps = [stopped("init", CONTAINERS_STARTED_AT, IMAGE_ID), stopped("test", "2025-01-01T00:01:00Z", IMAGE_ID)];

    expect(getTaskRunStepStartedAt(steps, "init")).toBe("2025-01-01T00:01:00Z");
  });

  it("has no start time for the steps of a task stopped before its containers start", () => {
    const steps = [stopped("init", CONTAINERS_STARTED_AT), stopped("test", CONTAINERS_STARTED_AT)];

    expect(getTaskRunStepStartedAt(steps, "init")).toBe("");
    expect(getTaskRunStepStartedAt(steps, "test")).toBe("");
  });

  it("has no start time for a first step stopped while a container of another step waits", () => {
    const steps = [stopped("init", CONTAINERS_STARTED_AT, IMAGE_ID), stopped("test", CONTAINERS_STARTED_AT)];

    expect(getTaskRunStepStartedAt(steps, "init")).toBe("");
  });

  it("starts a stopped step at the end of the previous step, and gives the next step no start time", () => {
    const steps = [
      init,
      stopped("test", CONTAINERS_STARTED_AT, IMAGE_ID),
      stopped("build", CONTAINERS_STARTED_AT, IMAGE_ID),
    ];

    expect(getTaskRunStepStartedAt(steps, "test")).toBe(INIT_FINISHED_AT);
    expect(getTaskRunStepStartedAt(steps, "build")).toBe("");
  });

  it("ignores the start of a later step that ended before the first container exits", () => {
    const steps = [running("init"), terminated("test", INIT_FINISHED_AT, INIT_FINISHED_AT)];

    expect(getTaskRunStepStartedAt(steps, "init")).toBe(CONTAINERS_STARTED_AT);
  });

  it("starts a killed first step at the last container start", () => {
    const steps = [
      terminated("init", CONTAINERS_STARTED_AT, TEST_FINISHED_AT, "OOMKilled"),
      running("test", "2025-01-01T00:01:00Z"),
    ];

    expect(getTaskRunStepStartedAt(steps, "init")).toBe("2025-01-01T00:01:00Z");
  });

  it("has no start time for a step skipped after a failed step", () => {
    const steps = [
      terminated("test", CONTAINERS_STARTED_AT, INIT_FINISHED_AT, "Error"),
      terminated("build", INIT_FINISHED_AT, INIT_FINISHED_AT, "Error"),
    ];

    expect(getTaskRunStepStartedAt(steps, "build")).toBe("");
  });

  it("keeps the start of a first step that ended by itself", () => {
    const steps = [init, running("test", "2025-01-01T00:00:10Z")];

    expect(getTaskRunStepStartedAt(steps, "init")).toBe(CONTAINERS_STARTED_AT);
  });

  it("keeps the start of a short step that ends before the previous container exits", () => {
    const steps = [init, terminated("test", "2025-01-01T00:00:30Z", "2025-01-01T00:00:30Z")];

    expect(getTaskRunStepStartedAt(steps, "test")).toBe("2025-01-01T00:00:30Z");
  });

  it("starts a killed step at the end of the previous step", () => {
    const steps = [init, terminated("test", CONTAINERS_STARTED_AT, TEST_FINISHED_AT, "OOMKilled")];

    expect(getTaskRunStepStartedAt(steps, "test")).toBe(INIT_FINISHED_AT);
  });

  it("has no start time for a step that waits for the previous step", () => {
    expect(getTaskRunStepStartedAt([running("init"), running("test")], "test")).toBe("");
  });

  it("uses the container start when it is later than the end of the previous step", () => {
    const steps = [init, running("test", "2025-01-01T00:01:00Z")];

    expect(getTaskRunStepStartedAt(steps, "test")).toBe("2025-01-01T00:01:00Z");
  });
});
