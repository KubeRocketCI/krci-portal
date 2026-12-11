import { describe, expect, it } from "vitest";
import { getAuditSummaryStats, getVulnSummaryStats } from "./utils";

const SUMMARY = { criticalCount: 1, highCount: 2, mediumCount: 3, lowCount: 4, unknownCount: 5 };

describe("getAuditSummaryStats", () => {
  it("prints each figure in the tinted chip text of its severity", () => {
    expect(getAuditSummaryStats(SUMMARY)).toEqual([
      { label: "Critical", value: 1, colorClass: "text-severity-critical-soft-foreground" },
      { label: "High", value: 2, colorClass: "text-severity-high-soft-foreground" },
      { label: "Medium", value: 3, colorClass: "text-severity-medium-soft-foreground" },
      { label: "Low", value: 4, colorClass: "text-severity-low-soft-foreground" },
    ]);
  });
});

describe("getVulnSummaryStats", () => {
  it("adds Unknown, its count in the Info chip text", () => {
    expect(getVulnSummaryStats(SUMMARY)).toEqual([
      { label: "Critical", value: 1, colorClass: "text-severity-critical-soft-foreground" },
      { label: "High", value: 2, colorClass: "text-severity-high-soft-foreground" },
      { label: "Medium", value: 3, colorClass: "text-severity-medium-soft-foreground" },
      { label: "Low", value: 4, colorClass: "text-severity-low-soft-foreground" },
      { label: "Unknown", value: 5, colorClass: "text-severity-info-soft-foreground" },
    ]);
  });
});
