import { NO_FINDING_COUNTS as NONE } from "@my-project/shared";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { severityCounts } from "@/modules/platform/security/components/shared/__fixtures__/severityCounts";
import { secretsFigure } from "../../exposedSecrets";
import { ExposedSecretsFigure } from ".";

const SECRETS = severityCounts({ Critical: 1, High: 2, Medium: 3 });

const renderFigure = (secrets: typeof NONE | null, secretsTruncated = false) =>
  render(<ExposedSecretsFigure figure={secretsFigure({ secrets, secretsTruncated })} />);

describe("ExposedSecretsFigure", () => {
  it("draws the total in one chip with a decorative key", () => {
    renderFigure(SECRETS);
    const chip = screen.getByText("6");

    expect(chip).toHaveClass("rounded-full");
    expect(chip.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it.each([
    ["a zero, for a scan that found none", NONE, "0"],
    ["a dash, where secrets were not scanned", null, "—"],
  ] as const)("prints %s as the muted figure", (_, secrets, text) => {
    renderFigure(secrets);

    expect(screen.getByText(text)).toHaveClass("text-muted-foreground");
  });

  it("prints the plus of a cut list after the total", () => {
    renderFigure(SECRETS, true);

    expect(screen.getByText("6+")).toBeInTheDocument();
  });
});
