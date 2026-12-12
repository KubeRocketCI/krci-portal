import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DefectDojoLink } from ".";

describe("DefectDojoLink", () => {
  it("names an icon link by its label", () => {
    render(<DefectDojoLink href="https://dd.test/finding/1" label="Finding CVE-2026-0001" />);

    expect(screen.getByRole("link", { name: "Finding CVE-2026-0001 (opens DefectDojo in a new tab)" })).toHaveAttribute(
      "href",
      "https://dd.test/finding/1"
    );
  });

  it("names a link with text by its label, which starts with the text it shows", () => {
    render(
      <DefectDojoLink href="https://dd.test/test/1" label="Test of registry/app on branch main">
        Test
      </DefectDojoLink>
    );

    const link = screen.getByRole("link", {
      name: "Test of registry/app on branch main (opens DefectDojo in a new tab)",
    });
    expect(link).toHaveTextContent("Test");
  });

  it("describes the link by the full text where the label is the shortened form of it", () => {
    render(
      <DefectDojoLink
        href="https://dd.test/finding/2"
        label="Secret Detected - GitHub Token"
        description="Secret Detected in /app/.env - GitHub Token"
      >
        Secret Detected - GitHub Token
      </DefectDojoLink>
    );

    const link = screen.getByRole("link", { name: "Secret Detected - GitHub Token (opens DefectDojo in a new tab)" });
    expect(link).toHaveAccessibleDescription("Secret Detected in /app/.env - GitHub Token");
  });
});
