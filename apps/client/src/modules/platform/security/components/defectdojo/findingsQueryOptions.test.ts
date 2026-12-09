import { describe, expect, it } from "vitest";
import { findingsQueryOptions } from "./findingsQueryOptions";

const staleTime = (data: Parameters<typeof findingsQueryOptions.staleTime>[0]["state"]["data"]) =>
  findingsQueryOptions.staleTime({ state: { data } });

describe("findingsQueryOptions", () => {
  it("keeps an answer with data for five minutes", () => {
    expect(staleTime({ state: "data" })).toBe(5 * 60 * 1000);
    expect(staleTime({ state: "data", parts: [{ state: "data" }, { state: "noScanData" }] })).toBe(5 * 60 * 1000);
  });

  it("asks again at the next visit when the answer carries no data", () => {
    expect(staleTime(undefined)).toBe(0);
    expect(staleTime({ state: "unreachable" })).toBe(0);
    expect(staleTime({ state: "noScanData" })).toBe(0);
  });

  it("asks again when a summary holds no data in any of its scan types: the first scan may report within minutes", () => {
    expect(staleTime({ state: "data", parts: [{ state: "noScanData" }, { state: "noScanData" }] })).toBe(0);
  });
});
