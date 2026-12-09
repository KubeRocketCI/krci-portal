import type { DependencyTrackProjectMetrics } from "@my-project/shared";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { VIOLATION_COLORS } from "@/modules/platform/security/pages/sca/constants/colors";
import { PolicyViolationProgressBar } from "./index";

describe("PolicyViolationProgressBar", () => {
  it("draws the violations by state, Info, Warn and Fail, each titled, on the default form with no link", () => {
    const metrics = {
      policyViolationsTotal: 6,
      policyViolationsInfo: 1,
      policyViolationsWarn: 2,
      policyViolationsFail: 3,
      policyViolationsLicenseTotal: 4,
      policyViolationsOperationalTotal: 0,
      policyViolationsSecurityTotal: 2,
    } as DependencyTrackProjectMetrics;
    const { container } = render(<PolicyViolationProgressBar metrics={metrics} />);

    const blocks = [...container.querySelectorAll<HTMLElement>("[title]")];
    expect(blocks.map((block) => block.title)).toEqual(["Info: 1", "Warn: 2", "Fail: 3"]);
    expect(blocks[2]).toHaveStyle({ backgroundColor: VIOLATION_COLORS.FAIL });
    expect(container.firstElementChild).toHaveClass("h-6", "border");
    expect(container.querySelector("a")).toBeNull();
  });
});
