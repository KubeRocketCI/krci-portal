import type { IssueSeverity } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { getSeverityBadgeClasses } from "@/modules/platform/security/constants/severity";
import { getSeverityConfig, SEVERITY_CONFIG } from "./severityConfig";

describe("getSeverityConfig", () => {
  it.each([
    ["BLOCKER", "bg-severity-critical-soft text-severity-critical-soft-foreground"],
    ["CRITICAL", "bg-severity-critical-soft text-severity-critical-soft-foreground"],
    ["MAJOR", "bg-severity-high-soft text-severity-high-soft-foreground"],
    ["MINOR", "bg-severity-medium-soft text-severity-medium-soft-foreground"],
    ["INFO", "bg-severity-low-soft text-severity-low-soft-foreground"],
  ] as const)("shows a %s issue in the chip %s", (sonar, chip) => {
    expect(getSeverityBadgeClasses(getSeverityConfig(sonar).severity).combined).toBe(chip);
  });

  it("gives a severity it does not know the entry of Info", () => {
    expect(getSeverityConfig("TRIVIAL" as IssueSeverity)).toBe(SEVERITY_CONFIG.INFO);
  });
});
