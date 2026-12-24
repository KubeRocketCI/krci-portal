import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AnalysisStateBadge } from "./AnalysisStateBadge";

describe("AnalysisStateBadge", () => {
  it.each([
    ["NOT_SET", "NOT ANALYZED"],
    ["IN_TRIAGE", "IN TRIAGE"],
  ] as const)("shows the state %s as %s", (state, label) => {
    render(<AnalysisStateBadge state={state} />);

    expect(screen.getByText(label)).toBeInTheDocument();
  });
});
