import { NO_FINDING_COUNTS as NONE } from "@my-project/shared";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { uploadDate } from "../utils";
import { SecurityStatus, StatusTooltipContent } from "./index";
import type { SecurityStatusValue } from "./types";

const CAPTION = "Runtime · all containers of krci-demo-dev";
const BASE = { caption: CAPTION, level: "runtime", subject: "this Environment" } as const;
const LINK = { href: "https://example.test/findings", linkLabel: "security findings of test-go-app" };
const UPLOAD = "2026-12-01T10:52:00Z";

describe("SecurityStatus", () => {
  it("is one link around its chips, the one tab stop, named by its caption, its text and its target", () => {
    render(
      <SecurityStatus {...BASE} value={{ state: "data", counts: { ...NONE, High: 2 }, secretsTotal: 1 }} link={LINK} />
    );

    const [link, ...others] = screen.getAllByRole("link");
    expect(others).toHaveLength(0);
    expect(link).toHaveAccessibleName(`${CAPTION}: High 2, 1 secret, security findings of test-go-app`);
    expect(link.querySelector("[tabindex]")).toBeNull();
  });

  it("links a Clean status as one link too", () => {
    render(<SecurityStatus {...BASE} value={{ state: "clean", lastUpload: null }} link={LINK} />);

    expect(screen.getByRole("link")).toHaveAccessibleName(`${CAPTION}: Clean, security findings of test-go-app`);
  });

  it.each<{ name: string; value: SecurityStatusValue; word: string }>([
    { name: "No scan data", value: { state: "noScanData" }, word: "No scan data" },
    { name: "Not running", value: { state: "notRunning" }, word: "Not running" },
    { name: "Unreachable", value: { state: "unreachable" }, word: "Unreachable" },
    {
      name: "data without a report or a secret",
      value: { state: "data", counts: null, secrets: null },
      word: "No scan data",
    },
  ])("renders no link for $name, which has nothing to open", ({ value, word }) => {
    render(<SecurityStatus {...BASE} value={value} link={LINK} />);

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: `${CAPTION}: ${word}` })).toBeInTheDocument();
  });

  it("draws data with nothing active as Clean", () => {
    render(<SecurityStatus {...BASE} value={{ state: "data", counts: NONE }} />);

    expect(screen.getByRole("img", { name: `${CAPTION}: Clean` })).toHaveTextContent("Clean");
  });

  it("draws only the secrets chip for secrets without a vulnerability report", () => {
    render(<SecurityStatus {...BASE} value={{ state: "data", counts: null, secretsTotal: 2 }} />);

    expect(screen.getByRole("img", { name: `${CAPTION}: 2 secrets` })).toHaveTextContent(/^2 secrets$/);
  });

  it("prints the date beside Clean with showDate, names it, and then needs no tooltip", () => {
    const date = uploadDate(UPLOAD);
    render(<SecurityStatus {...BASE} value={{ state: "clean", lastUpload: UPLOAD }} showDate />);

    const status = screen.getByRole("img", { name: `${CAPTION}: Clean, ${date}` });
    expect(status).toHaveTextContent(`Clean · ${date}`);
    expect(status).not.toHaveAttribute("tabindex");
  });

  it("is a tab stop for its tooltip, and none with tooltip false", () => {
    const value: SecurityStatusValue = { state: "data", counts: { ...NONE, High: 2, Medium: 1 } };
    const { unmount } = render(<SecurityStatus {...BASE} value={value} />);
    expect(screen.getByRole("img", { name: `${CAPTION}: High 2` })).toHaveAttribute("tabindex", "0");
    unmount();

    render(<SecurityStatus {...BASE} value={value} tooltip={false} />);
    expect(screen.getByRole("img", { name: `${CAPTION}: High 2` })).not.toHaveAttribute("tabindex");
  });

  it("offers Retry only for a failure a retry can mend", async () => {
    const onRetry = vi.fn();
    const { rerender } = render(<SecurityStatus {...BASE} value={{ state: "unreachable" }} onRetry={onRetry} />);

    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(<SecurityStatus {...BASE} value={{ state: "notConfigured" }} onRetry={onRetry} />);
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });

  it("draws a named skeleton while loading", () => {
    render(<SecurityStatus {...BASE} value={{ state: "loading" }} />);

    expect(screen.getByRole("status", { name: "Loading security status" })).toBeInTheDocument();
  });
});

describe("StatusTooltipContent", () => {
  it("opens each counts line with the icon of its kind, and a plain line with none", () => {
    render(
      <StatusTooltipContent
        lines={[
          { kind: "vulnerabilities", text: "Vulnerabilities: High 2" },
          { kind: "secrets", text: "Exposed secrets: Critical 1" },
          { kind: "plain", text: "Not running: 2" },
        ]}
      />
    );

    const icons = (text: string) => screen.getByText(text).closest("p")?.querySelectorAll("svg[aria-hidden='true']");
    const vulnerabilities = icons("Vulnerabilities: High 2");
    const secrets = icons("Exposed secrets: Critical 1");
    expect(vulnerabilities).toHaveLength(1);
    expect(secrets).toHaveLength(1);
    expect(vulnerabilities?.[0].innerHTML).not.toBe(secrets?.[0].innerHTML);
    expect(icons("Not running: 2")).toHaveLength(0);
  });
});
