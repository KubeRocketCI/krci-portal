import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { STATUS_COLORS } from "@/modules/platform/security/constants/colors";
import { StackedProgressBar } from "./index";

describe("StackedProgressBar, default form", () => {
  it("prints the number of each part", () => {
    render(
      <StackedProgressBar
        total={5}
        segments={[
          { label: "Critical", value: 3, fillClassName: "bg-severity-critical" },
          { label: "Failed", value: 2, color: STATUS_COLORS.FAILED },
        ]}
      />
    );

    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });
});
