import { describe, expect, it } from "vitest";
import { compareNames } from "./compareNames.js";

describe("compareNames", () => {
  it("orders by code unit: upper case before lower case, punctuation before digits before letters", () => {
    expect(["perf", "app1", "QA", "app.1", "app-1", "App"].sort(compareNames)).toEqual([
      "App",
      "QA",
      "app-1",
      "app.1",
      "app1",
      "perf",
    ]);
  });

  it("gives 0 for equal names", () => {
    expect(compareNames("main", "main")).toBe(0);
  });
});
