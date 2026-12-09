import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CLEAN_BADGE_CLASSES } from "../../../constants/severity";
import { NoFindingsBadge, StatusChip } from "./index";

describe("NoFindingsBadge", () => {
  it("is the Clean chip of a scan with no active finding: the clean tokens, the icon and its word", () => {
    render(<NoFindingsBadge />);

    const chip = screen.getByText("No findings");
    expect(chip).toHaveClass(CLEAN_BADGE_CLASSES.bg, CLEAN_BADGE_CLASSES.text, CLEAN_BADGE_CLASSES.border, "border");
    expect(chip).not.toHaveClass("rounded-full");
    expect(chip.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("takes the caller's word and classes", () => {
    render(<NoFindingsBadge label="Clean" className="ml-auto" />);

    expect(screen.getByText("Clean")).toHaveClass("ml-auto");
  });
});

describe("StatusChip", () => {
  it("is inert without a tooltip: no tab stop", () => {
    render(<StatusChip state="noScanData" name="Runtime: No scan data" />);

    expect(screen.getByRole("img", { name: "Runtime: No scan data" })).not.toHaveAttribute("tabindex");
  });

  it("is a named tab stop with a tooltip, and a pill in the sizes of the status element", () => {
    render(<StatusChip state="notRunning" size="sm" tooltip="Findings of stopped containers are not counted." />);

    const chip = screen.getByRole("img", { name: "Not running" });
    expect(chip).toHaveAttribute("tabindex", "0");
    expect(chip).toHaveClass("rounded-full", "h-5");
  });
});
