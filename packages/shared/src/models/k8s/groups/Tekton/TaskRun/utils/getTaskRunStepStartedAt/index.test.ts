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

const init = terminated("init", CONTAINERS_STARTED_AT, INIT_FINISHED_AT);

describe("getTaskRunStepStartedAt", () => {
  it("starts a running step at the end of the previous step", () => {
    const steps = [init, terminated("test", INIT_FINISHED_AT, TEST_FINISHED_AT), running("build")];

    expect(getTaskRunStepStartedAt(steps, "build")).toBe(TEST_FINISHED_AT);
  });

  it("starts a running first step at its container start", () => {
    expect(getTaskRunStepStartedAt([running("init"), running("test")], "init")).toBe(CONTAINERS_STARTED_AT);
  });

  it("keeps the start of a short step that ends before the previous container exits", () => {
    const steps = [init, terminated("test", "2025-01-01T00:00:30Z", "2025-01-01T00:00:30Z")];

    expect(getTaskRunStepStartedAt(steps, "test")).toBe("2025-01-01T00:00:30Z");
  });

  it("starts a cancelled or killed step at the end of the previous step", () => {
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
