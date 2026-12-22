import { render, screen } from "@testing-library/react";
import { ShieldAlert } from "lucide-react";
import { describe, expect, it } from "vitest";
import { SeverityCountBadge } from "./index";

/** The count badge as the tables render it: plain digits, a muted zero and a muted dash. */
describe("SeverityCountBadge in a table", () => {
  it("prints the digits of a count plain", () => {
    render(<SeverityCountBadge count={1284} severity="critical" />);

    expect(screen.getByText("1284")).toBeInTheDocument();
  });

  it("draws a zero as muted text, or as a pill when asked", () => {
    render(
      <>
        <SeverityCountBadge count={0} severity="High" />
        <SeverityCountBadge count={0} severity="medium" showZeroAsBadge />
      </>
    );

    const [muted, pill] = screen.getAllByText("0");
    expect(muted).toHaveClass("text-muted-foreground");
    expect(pill).toHaveClass("rounded-full");
  });

  it("draws a missing count as a muted dash, never as 0", () => {
    render(<SeverityCountBadge count={null} severity="Low" />);

    expect(screen.getByText("—")).toHaveClass("text-muted-foreground");
  });

  it("names the count where a column header does not", () => {
    render(
      <>
        <SeverityCountBadge count={4} severity="Info" ariaLabel="Info: 4" />
        <SeverityCountBadge count={null} severity="unknown" ariaLabel="Info: no scan data" />
      </>
    );

    expect(screen.getByRole("img", { name: "Info: 4" })).toHaveTextContent("4");
    expect(screen.getByRole("img", { name: "Info: no scan data" })).toHaveTextContent("—");
  });
});

describe("SeverityCountBadge as a chip of the security views", () => {
  const LINK = { href: "https://defectdojo.example/test/7", linkLabel: "Image scans of test-go-app" };

  it("prints a verdict as its icon, its word and its count, filled for Critical", () => {
    render(
      <SeverityCountBadge count={3} severity="Critical" label="Critical" icon={ShieldAlert} tone="solid" size="sm" />
    );

    const chip = screen.getByText("Critical 3");
    expect(chip.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(chip).toHaveClass("bg-severity-critical");
  });

  it("is the link to what it counts: one anchor named by its text and the target, with no title", () => {
    render(<SeverityCountBadge count={2} severity="High" label="High" link={LINK} />);

    const link = screen.getByRole("link", { name: "High 2, Image scans of test-go-app" });
    expect(link).toHaveTextContent("High 2");
    expect(link).not.toHaveAttribute("title");
  });

  it("names a chip that prints less by its text, then its full words", () => {
    render(<SeverityCountBadge count={1} severity="Info" expanded="1 secret" link={LINK} />);

    expect(screen.getByRole("link", { name: "1, 1 secret, Image scans of test-go-app" })).toBeInTheDocument();
  });

  it("never links a zero or a dash, a zero drawn as a pill included", () => {
    render(
      <>
        <SeverityCountBadge count={0} severity="High" link={LINK} />
        <SeverityCountBadge count={0} severity="High" showZeroAsBadge link={LINK} />
        <SeverityCountBadge count={null} severity="High" link={LINK} />
      </>
    );

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
