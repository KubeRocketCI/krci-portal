import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CLEAN_BADGE_CLASSES } from "../../../constants/severity";
import { NoFindingsBadge, StatusChip } from "./index";

describe("NoFindingsBadge", () => {
  it("is the Clean chip of a scan with no active finding: the clean fill, a hidden icon and its word", () => {
    render(<NoFindingsBadge />);

    const chip = screen.getByText("No findings");
    expect(chip).toHaveClass(CLEAN_BADGE_CLASSES.bg);
    expect(chip.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("StatusChip", () => {
  it("is inert without a tooltip: no tab stop", () => {
    render(<StatusChip state="noScanData" name="Runtime: No scan data" />);

    expect(screen.getByRole("img", { name: "Runtime: No scan data" })).not.toHaveAttribute("tabindex");
  });

  it("is a named tab stop with a tooltip", () => {
    render(<StatusChip state="notRunning" tooltip="Findings of stopped containers are not counted." />);

    expect(screen.getByRole("img", { name: "Not running" })).toHaveAttribute("tabindex", "0");
  });
});
