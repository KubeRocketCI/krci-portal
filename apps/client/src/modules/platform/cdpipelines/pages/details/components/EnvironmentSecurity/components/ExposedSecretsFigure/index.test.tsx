import { NO_FINDING_COUNTS as NONE } from "@my-project/shared";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { getSeverityBadgeClasses } from "@/modules/platform/security/constants/severity";
import { SeverityCountBadge } from "@/modules/platform/security/components/shared/SeverityCountBadge";
import { severityCounts } from "@/modules/platform/security/components/shared/__fixtures__/severityCounts";
import { secretsFigure } from "../../exposedSecrets";
import { ExposedSecretsFigure } from ".";

const SECRETS = severityCounts({ Critical: 1, High: 2, Medium: 3 });

const renderFigure = (secrets: typeof NONE | null, secretsTruncated = false) =>
  render(<ExposedSecretsFigure figure={secretsFigure({ secrets, secretsTruncated })} />);

/** The classes of the "H n" chip on the same card, less its colours: its size and shape. */
function counterpartShape(): string[] {
  const chip = render(<SeverityCountBadge severity="High" count={8} />).container.firstElementChild;
  const colours = getSeverityBadgeClasses("High").combined.split(" ");
  return Array.from(chip?.classList ?? []).filter((name) => !colours.includes(name));
}

describe("ExposedSecretsFigure", () => {
  it("draws the key and the total in one chip of the size and shape of C and H, in the soft Low colours", () => {
    const shape = counterpartShape();
    const chip = within(renderFigure(SECRETS).container).getByText("6");

    expect(shape.length).toBeGreaterThan(0);
    expect(chip).toHaveClass(...shape, "bg-severity-low-soft", "text-severity-low-soft-foreground");
    const key = chip.querySelector("svg");
    expect(key).toHaveClass("lucide-key-round");
    expect(key).toHaveAttribute("aria-hidden", "true");
    // Its own size: a card's descendant rule for unsized icons would draw it at 16 px.
    expect(key).toHaveClass("size-3");
  });

  it.each([
    ["a zero, for a scan that found none", NONE, "0"],
    ["a dash, where secrets were not scanned", null, "—"],
  ] as const)("prints %s as the muted figure with its key and no chip, as C and H print theirs", (_, secrets, text) => {
    renderFigure(secrets);
    const figure = screen.getByText(text);

    expect(figure).toHaveClass("text-muted-foreground");
    expect(figure).not.toHaveClass("rounded-full");
    expect(figure.querySelector("svg")).toHaveClass("lucide-key-round");
  });

  it("prints the plus of a cut list inside the chip", () => {
    renderFigure(SECRETS, true);

    expect(screen.getByText("6+")).toHaveClass("rounded-full", "bg-severity-low-soft");
  });
});
