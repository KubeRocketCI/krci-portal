import { NO_FINDING_COUNTS as NONE, TRIAGED_RUNTIME_SCAN_LIMIT } from "@my-project/shared";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { getSeverityBadgeClasses, getSeverityFillClasses } from "../../../constants/severity";
import { SecretsChip } from "./index";

const SECRETS = { ...NONE, Critical: 1, High: 1 };
const LINK = { href: "https://example.test/secrets", linkLabel: "exposed secrets of krci-demo-dev" };

describe("SecretsChip", () => {
  it("counts the exposed secrets with the noun in the singular for one", () => {
    render(
      <>
        <SecretsChip secrets={{ ...NONE, Low: 1 }} />
        <SecretsChip secrets={SECRETS} />
        <SecretsChip secrets={{ ...NONE, High: TRIAGED_RUNTIME_SCAN_LIMIT }} truncated />
      </>
    );

    expect(screen.getByText("1 secret")).toBeInTheDocument();
    expect(screen.getByText("2 secrets")).toBeInTheDocument();
    expect(screen.getByText(`${TRIAGED_RUNTIME_SCAN_LIMIT}+ secrets`)).toBeInTheDocument();
  });

  it("is filled by a worst severity that needs attention, tinted by any other, and Info-tinted by a bare number", () => {
    render(
      <>
        <SecretsChip secrets={SECRETS} />
        <SecretsChip secrets={{ ...NONE, Low: 1 }} />
        <SecretsChip secrets={3} />
      </>
    );

    expect(screen.getByText("2 secrets")).toHaveClass(getSeverityFillClasses("Critical").fill);
    expect(screen.getByText("1 secret")).toHaveClass(...getSeverityBadgeClasses("Low").combined.split(" "));
    expect(screen.getByText("3 secrets")).toHaveClass(...getSeverityBadgeClasses("Info").combined.split(" "));
  });

  it("draws a named dash without an exposed-secrets scan, and nothing without a secret", () => {
    const { container } = render(<SecretsChip secrets={NONE} />);
    expect(container).toBeEmptyDOMElement();

    render(<SecretsChip secrets={null} />);
    expect(screen.getByRole("img", { name: "Exposed secrets: no scan data" })).toHaveTextContent("—");
  });

  it("prints only the figure when compact, and names it in full", () => {
    render(<SecretsChip secrets={SECRETS} display="compact" />);

    expect(screen.getByRole("img", { name: "2 exposed secrets" })).toHaveTextContent(/^2$/);
  });

  it("is one link named by its text and its target, compact or not", () => {
    render(
      <>
        <SecretsChip secrets={SECRETS} link={LINK} />
        <SecretsChip secrets={SECRETS} display="compact" link={LINK} />
      </>
    );

    expect(screen.getAllByRole("link").map((link) => link.getAttribute("aria-label"))).toEqual([
      "2 secrets, exposed secrets of krci-demo-dev",
      "2, 2 secrets, exposed secrets of krci-demo-dev",
    ]);
  });

  it("is a named tab stop only for a tooltip of its own", () => {
    render(
      <>
        <SecretsChip secrets={SECRETS} tooltip="Exposed secrets: Critical 1 · High 1" />
        <SecretsChip secrets={{ ...NONE, Low: 1 }} />
      </>
    );

    expect(screen.getByRole("img", { name: "2 exposed secrets" })).toHaveAttribute("tabindex", "0");
    expect(screen.getByText("1 secret")).not.toHaveAttribute("tabindex");
  });
});
