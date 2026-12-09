import { describe, expect, it } from "vitest";
import { formatCount } from "./index";

describe("formatCount", () => {
  it.each([
    [0, "0"],
    [999, "999"],
    [1604, "1,604"],
    [1_000_000, "1,000,000"],
  ])("groups %i as %s", (value, expected) => {
    expect(formatCount(value)).toBe(expected);
  });
});
