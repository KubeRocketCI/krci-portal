import { describe, expect, it } from "vitest";
import { statusWithoutData } from "./statusWithoutData";

describe("statusWithoutData", () => {
  it("is loading until the answer or a failure comes", () => {
    expect(statusWithoutData(undefined, null)).toEqual({ state: "loading" });
  });

  it("says why a request failed", () => {
    expect(statusWithoutData(undefined, { message: "403 Forbidden" })).toEqual({
      state: "loadFailed",
      message: "403 Forbidden",
    });
  });

  it.each(["notConfigured", "unreachable", "noScanData"] as const)("is %s when the answer is", (state) => {
    expect(statusWithoutData({ state }, null)).toEqual({ state });
  });

  it("reads the answer before the error of a refetch that failed after it", () => {
    expect(statusWithoutData({ state: "noScanData" }, { message: "502 Bad Gateway" })).toEqual({
      state: "noScanData",
    });
  });
});
