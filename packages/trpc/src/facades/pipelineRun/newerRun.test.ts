import { describe, expect, it, vi } from "vitest";
import type { PipelineRun } from "@my-project/shared";
import {
  findNewerRun,
  findNewestRun,
  MAX_NEWER_RUN_READS,
  NEWER_RUN_BUDGET_MS,
  type NewerRunPage,
} from "./newerRun.js";

function run(name: string, creationTimestamp?: string, startTime?: string): PipelineRun {
  return {
    apiVersion: "tekton.dev/v1",
    kind: "PipelineRun",
    metadata: { name, namespace: "edp", ...(creationTimestamp ? { creationTimestamp } : {}) },
    spec: {},
    ...(startTime ? { status: { startTime } } : {}),
  } as PipelineRun;
}

const SOURCE = run("build-main-aaaaa", "2026-12-10T10:00:00Z");

function pagesOf(...pages: NewerRunPage[]) {
  const read = vi.fn(
    async (_cursor: string | undefined) => pages[read.mock.calls.length - 1] ?? { runs: [], nextCursor: null }
  );
  return read;
}

describe("findNewerRun", () => {
  it("gives the first run after the Source run when its time is later", async () => {
    const newer = run("build-main-bbbbb", "2026-12-10T10:00:01Z");
    const read = pagesOf({ runs: [newer, SOURCE], nextCursor: "next" });

    expect(await findNewerRun(read, SOURCE, vi.fn())).toBe(newer);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("gives nothing when the first other run has the same time", async () => {
    const read = pagesOf({ runs: [run("build-main-bbbbb", "2026-12-10T10:00:00Z"), SOURCE], nextCursor: "next" });

    expect(await findNewerRun(read, SOURCE, vi.fn())).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("gives nothing when the first other run is older and reads no more", async () => {
    const read = pagesOf({ runs: [SOURCE, run("build-main-bbbbb", "2026-12-10T09:00:00Z")], nextCursor: "next" });

    expect(await findNewerRun(read, SOURCE, vi.fn())).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("skips the Source run itself when its copy sorts first with a later time", async () => {
    const archivedSource = run("build-main-aaaaa", "2026-12-10T10:30:00Z");

    expect(await findNewerRun(pagesOf({ runs: [archivedSource], nextCursor: null }), SOURCE, vi.fn())).toBeUndefined();
  });

  it("finds a run that the list puts below the Source run", async () => {
    const archivedSource = run("build-main-aaaaa", "2026-12-10T10:30:00Z");
    const newer = run("build-main-bbbbb", "2026-12-10T10:15:00Z");

    expect(await findNewerRun(pagesOf({ runs: [archivedSource, newer], nextCursor: null }), SOURCE, vi.fn())).toBe(
      newer
    );
  });

  it("follows the cursor over a page with no other run", async () => {
    const newer = run("build-main-bbbbb", "2026-12-10T11:00:00Z");
    const read = pagesOf(
      { runs: [], nextCursor: "one" },
      { runs: [SOURCE], nextCursor: "two" },
      { runs: [newer], nextCursor: null }
    );

    expect(await findNewerRun(read, SOURCE, vi.fn())).toBe(newer);
    expect(read.mock.calls.map(([cursor]) => cursor)).toEqual([undefined, "one", "two"]);
  });

  it("gives nothing and logs a fault when the pages never give another run", async () => {
    const logFault = vi.fn();
    const read = vi.fn(async () => ({ runs: [], nextCursor: "again" }));

    expect(await findNewerRun(read, SOURCE, logFault)).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(MAX_NEWER_RUN_READS);
    expect(logFault).toHaveBeenCalledOnce();
  });

  it("gives nothing and logs a fault when the time limit ends the reads", async () => {
    vi.useFakeTimers();
    try {
      const logFault = vi.fn();
      const read = vi.fn(async () => {
        vi.advanceTimersByTime(NEWER_RUN_BUDGET_MS / 2 + 1);
        return { runs: [], nextCursor: "again" };
      });

      expect(await findNewerRun(read, SOURCE, logFault)).toBeUndefined();
      expect(read).toHaveBeenCalledTimes(2);
      expect(logFault).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it("reads the start time of a Source run that has no creation time", async () => {
    const source = run("build-main-aaaaa", undefined, "2026-12-10T10:00:00Z");
    const newer = run("build-main-bbbbb", "2026-12-10T10:00:01Z");

    expect(await findNewerRun(pagesOf({ runs: [newer], nextCursor: null }), source, vi.fn())).toBe(newer);
  });

  it("counts each other run as newer when the Source run has no time", async () => {
    const source = run("build-main-aaaaa");
    const other = run("build-main-bbbbb", "2026-12-10T08:00:00Z");

    expect(await findNewerRun(pagesOf({ runs: [other], nextCursor: null }), source, vi.fn())).toBe(other);
  });

  it("passes a fault of the read on", async () => {
    const read = vi.fn(async () => {
      throw new Error("read failed");
    });

    await expect(findNewerRun(read, SOURCE, vi.fn())).rejects.toThrow("read failed");
  });
});

const SUBJECT = "Build runs of Branch edp/api-server-main";

describe("findNewestRun", () => {
  it("gives the first run of the first page and reads no more", async () => {
    const newest = run("build-main-bbbbb", "2026-12-10T11:00:00Z");
    const read = pagesOf({ runs: [newest, SOURCE], nextCursor: "next" });

    expect(await findNewestRun(read, vi.fn(), SUBJECT)).toBe(newest);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("follows the cursor over a page with no run", async () => {
    const newest = run("build-main-bbbbb", "2026-12-10T11:00:00Z");
    const read = pagesOf({ runs: [], nextCursor: "one" }, { runs: [newest], nextCursor: null });

    expect(await findNewestRun(read, vi.fn(), SUBJECT)).toBe(newest);
    expect(read.mock.calls.map(([cursor]) => cursor)).toEqual([undefined, "one"]);
  });

  it("gives nothing, and logs no fault, at the end of a list with no run", async () => {
    const logFault = vi.fn();

    expect(await findNewestRun(pagesOf({ runs: [], nextCursor: null }), logFault, SUBJECT)).toBeUndefined();
    expect(logFault).not.toHaveBeenCalled();
  });

  it("gives nothing and logs a fault when the pages never give a run", async () => {
    const logFault = vi.fn();
    const read = vi.fn(async () => ({ runs: [], nextCursor: "again" }));

    expect(await findNewestRun(read, logFault, SUBJECT)).toBeUndefined();
    expect(read).toHaveBeenCalledTimes(MAX_NEWER_RUN_READS);
    expect(logFault).toHaveBeenCalledOnce();
    expect(logFault.mock.calls[0][1]).toContain(SUBJECT);
  });

  it("passes a fault of the read on", async () => {
    const read = vi.fn(async () => {
      throw new Error("read failed");
    });

    await expect(findNewestRun(read, vi.fn(), SUBJECT)).rejects.toThrow("read failed");
  });
});
