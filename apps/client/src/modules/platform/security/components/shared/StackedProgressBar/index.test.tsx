import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { STATUS_COLORS } from "@/modules/platform/security/constants/colors";
import { StackedProgressBar } from "./index";

describe("StackedProgressBar, default form", () => {
  it("prints a part's number in its label color where it has one, and in white with a shadow where it has none", () => {
    render(
      <StackedProgressBar
        total={5}
        segments={[
          {
            label: "Critical",
            value: 3,
            fillClassName: "bg-severity-critical",
            labelClassName: "text-severity-critical-foreground",
          },
          { label: "Failed", value: 2, color: STATUS_COLORS.FAILED },
        ]}
      />
    );

    const colored = screen.getByText("3");
    expect(colored).toHaveClass("text-severity-critical-foreground");
    expect(colored).not.toHaveClass("text-white");
    expect(screen.getByText("2")).toHaveClass("text-white", "drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]");
  });
});
