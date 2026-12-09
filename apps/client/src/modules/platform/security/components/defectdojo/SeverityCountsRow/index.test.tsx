import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TESTBED_COUNTS } from "../../shared/__fixtures__/severityCounts";
import { SeverityCountsRow } from "./index";

const LABEL = "Runtime findings of krci-demo-dev";
const linkFor = (severity: string) => ({
  href: `https://example.test/${severity}`,
  linkLabel: "vulnerabilities of krci-demo-dev",
});

describe("SeverityCountsRow", () => {
  it("prints with its defaults an initial and a named count per severity, and no link", () => {
    render(<SeverityCountsRow counts={TESTBED_COUNTS} label={LABEL} />);

    const group = screen.getByRole("group", { name: LABEL });
    expect(group.textContent?.replace(/\s+/g, "")).toBe("C3H4M4L1I21");
    expect(
      within(group)
        .getAllByRole("img")
        .map((chip) => chip.getAttribute("aria-label"))
    ).toEqual(["Critical: 3", "High: 4", "Medium: 4", "Low: 1", "Info: 21"]);
    expect(within(group).queryByRole("link")).not.toBeInTheDocument();
  });

  it("names a dash by why there are no counts", () => {
    render(<SeverityCountsRow counts={null} label="Built image" missing="no vulnerability report" />);

    expect(screen.getAllByRole("img").map((chip) => chip.getAttribute("aria-label"))).toEqual([
      "Critical: no vulnerability report",
      "High: no vulnerability report",
      "Medium: no vulnerability report",
      "Low: no vulnerability report",
      "Info: no vulnerability report",
    ]);
  });

  it("makes the label and the chip of each severity with a finding one link, and never a zero", () => {
    render(<SeverityCountsRow counts={{ ...TESTBED_COUNTS, Low: 0 }} label={LABEL} linkFor={linkFor} />);

    expect(screen.getAllByRole("link").map((link) => link.getAttribute("aria-label"))).toEqual([
      "C 3, Critical 3, vulnerabilities of krci-demo-dev",
      "H 4, High 4, vulnerabilities of krci-demo-dev",
      "M 4, Medium 4, vulnerabilities of krci-demo-dev",
      "I 21, Info 21, vulnerabilities of krci-demo-dev",
    ]);
    expect(screen.getByRole("img", { name: "Low: 0" })).toBeInTheDocument();
  });

  it("prints the word in the chip of each severity with a finding, named as with the word before it", () => {
    render(<SeverityCountsRow counts={{ ...TESTBED_COUNTS, Low: 0 }} label={LABEL} labelStyle="inside" activeOnly />);

    const group = screen.getByRole("group", { name: LABEL });
    expect(
      within(group)
        .getAllByRole("img")
        .map((chip) => [chip.textContent, chip.getAttribute("aria-label")])
    ).toEqual([
      ["Critical 3", "Critical: 3"],
      ["High 4", "High: 4"],
      ["Medium 4", "Medium: 4"],
      ["Info 21", "Info: 21"],
    ]);
  });

  it("makes each chip with the word in it one link, named by its text and its target", () => {
    render(
      <SeverityCountsRow
        counts={TESTBED_COUNTS}
        label={LABEL}
        labelStyle="inside"
        only={["Critical", "High"]}
        linkFor={linkFor}
      />
    );

    const links = screen.getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("aria-label")])).toEqual([
      ["Critical 3", "Critical 3, vulnerabilities of krci-demo-dev"],
      ["High 4", "High 4, vulnerabilities of krci-demo-dev"],
    ]);
    // The word is in the chip: no element holds it apart, as the word before a chip does.
    expect(within(links[0]).queryByText("Critical")).not.toBeInTheDocument();
  });

  it("prints only the given severities, in their order, by name", () => {
    render(<SeverityCountsRow counts={TESTBED_COUNTS} label={LABEL} only={["High", "Critical"]} labelStyle="name" />);

    expect(screen.getByRole("group").textContent?.replace(/\s+/g, " ").trim()).toBe("High 4 Critical 3");
  });
});
