import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ConditionsTable } from "./index";

const conds = [
  {
    type: "Established",
    status: "True",
    lastTransitionTime: "2026-05-15T10:00:00Z",
    reason: "InitialNamesAccepted",
    message: "the initial names have been accepted",
  },
  {
    type: "NamesAccepted",
    status: "False",
    lastTransitionTime: "2026-05-15T11:00:00Z",
    reason: "Conflict",
    message: "name conflict with another CRD",
  },
];

describe("ConditionsTable", () => {
  it("renders an empty-state message when conditions array is empty", () => {
    render(<ConditionsTable conditions={[]} />);
    expect(screen.getByText(/no conditions reported/i)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("renders all 5 column headers and each condition row", () => {
    render(<ConditionsTable conditions={conds} />);
    for (const h of ["Type", "Status", "Last Transition", "Reason", "Message"]) {
      const header = screen.getByRole("columnheader", { name: h });
      expect(header).toBeInTheDocument();
      expect(header).toHaveAttribute("scope", "col");
    }
    expect(screen.getByText("Established")).toBeInTheDocument();
    expect(screen.getByText("NamesAccepted")).toBeInTheDocument();
  });

  it.each([
    ["Established", "True", "success"],
    ["NamesAccepted", "False", "destructive"],
    // Gateway API condition types
    ["Accepted", "True", "success"],
    ["Programmed", "True", "success"],
    ["ResolvedRefs", "True", "success"],
    ["Accepted", "False", "destructive"],
    ["Established", "Unknown", "secondary"],
    ["SomethingCustom", "Unknown", "secondary"],
  ])("maps %s=%s to the %s badge variant", (type, status, variant) => {
    render(
      <ConditionsTable
        conditions={[{ type, status, lastTransitionTime: "2026-05-15T10:00:00Z", reason: "", message: "" }]}
      />
    );
    const badge = screen.getByText(type).closest("[data-variant]");
    expect(badge?.getAttribute("data-variant")).toBe(variant);
  });
});
