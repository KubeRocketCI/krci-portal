import { DEFECTDOJO_FINDING_STATES } from "@my-project/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DefectDojoClient, dataOf, type DefectDojoFindingStateFilter } from "../../../clients/defectDojo/index.js";
import {
  SEMGREP,
  activeFindings,
  createFakeDefectDojo,
  makeTest,
  makeTriagedFinding,
} from "../__fixtures__/testDoubles.js";
import { clearSecurityOverviewCache, withCountCache } from "./cache.js";

const LISTED = { state: "active", testExists: true } as const;

/**
 * A DefectDojo with test 1 that holds two active High findings and a mitigated one, the calls of its count read, and
 * `ask`: the active count of a listed test, each time for a caller of its own.
 */
function givenSource() {
  const source = createFakeDefectDojo({
    tests: [makeTest({ id: 1, scanType: SEMGREP })],
    findings: { 1: [...activeFindings(1, "High", 2), makeTriagedFinding({ id: 1900, testId: 1, severity: "Low" })] },
  });
  const ask = (testId = 1) => withCountCache(source).getSeverityCounts({ testId }, LISTED);
  return { source, ask, read: vi.spyOn(source, "getSeverityCounts") };
}

describe("the count cache", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    clearSecurityOverviewCache();
  });

  it("answers every caller from one read for 60 s", async () => {
    const { ask, read } = givenSource();

    const first = await ask();
    vi.advanceTimersByTime(59_999);
    const second = await ask();

    expect(first).toEqual({
      state: "data",
      data: { total: 2, active: 2, severity: { Critical: 0, High: 2, Medium: 0, Low: 0, Info: 0 } },
    });
    expect(second).toEqual(first);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("reads a count again once it is 60 s old", async () => {
    const { ask, read } = givenSource();

    await ask();
    vi.advanceTimersByTime(60_000);
    await ask();

    expect(read).toHaveBeenCalledTimes(2);
  });

  it("sends one request for callers that ask at the same time", async () => {
    const { ask, read } = givenSource();

    const answers = await Promise.all([ask(), ask(), ask()]);

    expect(answers.map(({ state }) => state)).toEqual(["data", "data", "data"]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("keeps an answer of no scan data: a test that the client looked up and did not find", async () => {
    const { source, read } = givenSource();
    const askForMissing = () => withCountCache(source).getSeverityCounts({ testId: 404 });

    expect([await askForMissing(), await askForMissing()]).toEqual([{ state: "noScanData" }, { state: "noScanData" }]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("holds 5,000 counts: the 5,001st drops the oldest stored", async () => {
    const { ask, read } = givenSource();

    for (let testId = 1; testId <= 5_001; testId += 1) {
      await ask(testId);
    }
    await ask(2);
    expect(read).toHaveBeenCalledTimes(5_001);

    await ask(1);
    expect(read).toHaveBeenCalledTimes(5_002);
  });

  it("serves the client itself: its reads are methods of its class, its scope a getter", async () => {
    const client = new DefectDojoClient({ apiBaseURL: "https://defectdojo.example.test/api/v2", token: "" });
    const counted = withCountCache(client);

    const answers = await Promise.all([
      counted.getSeverityCounts({ testId: 1 }),
      counted.listTests({ tags: ["app:demo"] }),
      counted.listFindings({ scope: { testId: 1 } }),
      counted.listProductsWithTagText("k8s-namespace"),
    ]);

    expect(answers.map(({ state }) => state)).toEqual([
      "notConfigured",
      "notConfigured",
      "notConfigured",
      "notConfigured",
    ]);
    expect(counted.cacheScope).toBe(client.cacheScope);
  });

  describe("a read that failed", () => {
    // A timeout, a refused connection and a non-2xx answer arrive as "unreachable".
    it.each(["unreachable", "notConfigured"] as const)(
      "is answered as %s and not kept: the next ask reads again",
      async (outage) => {
        const { ask, read } = givenSource();
        read.mockResolvedValueOnce({ state: outage });

        const first = await ask();
        const second = await ask();

        expect(first).toEqual({ state: outage });
        expect(second.state).toBe("data");
        expect(read).toHaveBeenCalledTimes(2);
      }
    );

    it("is thrown on and not kept when the client throws", async () => {
      const { ask, read } = givenSource();
      read.mockRejectedValueOnce(new Error("DefectDojo answered in an unknown shape"));

      await expect(ask()).rejects.toThrow("unknown shape");
      const second = await ask();

      expect(second.state).toBe("data");
      expect(read).toHaveBeenCalledTimes(2);
    });

    it("is the one answer of every caller that asked at the same time", async () => {
      const { ask, read } = givenSource();
      read.mockResolvedValueOnce({ state: "unreachable" });

      const answers = await Promise.all([ask(), ask(), ask()]);

      expect(answers).toEqual([{ state: "unreachable" }, { state: "unreachable" }, { state: "unreachable" }]);
      expect(read).toHaveBeenCalledTimes(1);
    });
  });

  describe("one entry", () => {
    it("is the count of one finding state", async () => {
      const { source, read } = givenSource();
      const states: DefectDojoFindingStateFilter[] = [...DEFECTDOJO_FINDING_STATES, "any"];

      const totals: Record<string, number | undefined> = {};
      for (const state of states) {
        const answer = await withCountCache(source).getSeverityCounts({ testId: 1 }, { state, testExists: true });
        totals[state] = dataOf(answer)?.total;
      }

      expect(totals).toEqual({ active: 2, mitigated: 1, falsePositive: 0, outOfScope: 0, riskAccepted: 0, any: 3 });
      expect(read).toHaveBeenCalledTimes(states.length);
    });

    it("is the count of a test known to exist, or of one the client looks up: for a test that is gone they differ", async () => {
      const { source, ask, read } = givenSource();
      const askLookedUp = () => withCountCache(source).getSeverityCounts({ testId: 404 }, { state: "active" });

      const answers = [await ask(404), await askLookedUp(), await ask(404), await askLookedUp()];

      expect(answers.map((answer) => dataOf(answer)?.total ?? answer.state)).toEqual([
        0,
        "noScanData",
        0,
        "noScanData",
      ]);
      expect(read).toHaveBeenCalledTimes(2);
    });

    it("is the count of one DefectDojo and Product Type", async () => {
      const { source, ask, read } = givenSource();
      const other = { ...source, cacheScope: "https://other.example.test/api\nOther Product Type" };

      await ask();
      await withCountCache(other).getSeverityCounts({ testId: 1 }, LISTED);
      await withCountCache(other).getSeverityCounts({ testId: 1 }, LISTED);

      expect(read).toHaveBeenCalledTimes(2);
    });

    it("is the count of one test, or of one set of products in any order", async () => {
      const { source, ask, read } = givenSource();
      const askForProducts = (...productIds: number[]) => withCountCache(source).getSeverityCounts({ productIds });

      await ask(7);
      await askForProducts(7);
      await askForProducts(12, 7, 9);
      await askForProducts(7, 9, 12);
      await askForProducts(9, 12);

      expect(read.mock.calls.map(([scope]) => scope)).toEqual([
        { testId: 7 },
        { productIds: [7] },
        { productIds: [12, 7, 9] },
        { productIds: [9, 12] },
      ]);
    });
  });
});
