import { NO_FINDING_COUNTS } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { TESTBED_COUNTS as TESTBED } from "./__fixtures__/severityCounts";
import { describeCounts, describeCountsLine } from "./counts";

describe("describeCounts", () => {
  it("names all five counts in plain digits, the zeros too", () => {
    expect(describeCounts(TESTBED)).toBe("Critical 3, High 4, Medium 4, Low 1, Info 21");
    expect(describeCounts({ ...TESTBED, Info: 0, Low: 1284 })).toBe("Critical 3, High 4, Medium 4, Low 1284, Info 0");
  });
});

describe("describeCountsLine", () => {
  it("is the tooltip line: the severities with a finding, in order, digits grouped", () => {
    expect(describeCountsLine(TESTBED)).toBe("Critical 3 · High 4 · Medium 4 · Low 1 · Info 21");
    expect(describeCountsLine({ ...TESTBED, Critical: 0, Medium: 0, Info: 1284 })).toBe("High 4 · Low 1 · Info 1,284");
  });

  it("keeps to a subset, in its order", () => {
    expect(describeCountsLine(TESTBED, ["Critical", "High"])).toBe("Critical 3 · High 4");
  });

  it("is empty when no severity has a finding", () => {
    expect(describeCountsLine(NO_FINDING_COUNTS)).toBe("");
  });
});
