import { NO_FINDING_COUNTS } from "@my-project/shared";
import { act, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { stubResizeObserver } from "@/test/utils/resize-observer";
import { HIGH_VOLUME_BAR_WIDTHS, HIGH_VOLUME_COUNTS, TESTBED_COUNTS } from "../__fixtures__/severityCounts";
import { BLOCK_GAP_PX, LABEL_FLOOR_PX, MIN_BLOCK_PX } from "../StackedProgressBar/layout";
import { SeverityBar } from "./index";

const CAPTION = "Runtime · all containers of krci-demo-dev";
const NAME = `${CAPTION}: Critical 3, High 4, Medium 4, Low 1, Info 21`;
/** The labels of `HIGH_VOLUME_COUNTS` (4,800 findings) on a tall bar 603 px wide. */
const LABELS_AT_603 = /^C 212High 1,604Medium 1,388Low 702Info 894$/;

const mockOffsetWidth = (width: () => number) =>
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(width);

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a static bar", () => {
  it("is one image named by its caption and all five counts, and a tab stop for its tooltip", () => {
    render(<SeverityBar counts={{ ...TESTBED_COUNTS, Low: 0 }} caption={CAPTION} />);

    const bar = screen.getByRole("img", { name: `${CAPTION}: Critical 3, High 4, Medium 4, Low 0, Info 21` });
    expect(bar).toHaveAttribute("tabindex", "0");
    expect(bar).toHaveTextContent("");
    expect(bar.children).toHaveLength(4);
  });

  it("draws a thin bar with its gap and the plain minimum, no floor, clipping what does not fit", () => {
    render(<SeverityBar counts={TESTBED_COUNTS} caption={CAPTION} />);

    const bar = screen.getByRole("img", { name: NAME });
    expect(bar).toHaveStyle({ gap: `${BLOCK_GAP_PX}px` });
    expect(bar).toHaveClass("h-2", "overflow-hidden");
    for (const block of bar.children) expect(block).toHaveStyle({ minWidth: `${MIN_BLOCK_PX.thin}px` });
  });

  it("keeps its role and name with tooltip false, and is then no tab stop", () => {
    render(<SeverityBar counts={TESTBED_COUNTS} caption={CAPTION} tooltip={false} />);

    expect(screen.getByRole("img", { name: NAME })).not.toHaveAttribute("tabindex");
  });

  it("is no tab stop with one part, which needs no tooltip", () => {
    render(<SeverityBar counts={{ ...NO_FINDING_COUNTS, High: 2 }} caption={CAPTION} />);

    expect(screen.getByRole("img")).not.toHaveAttribute("tabindex");
  });

  it("is hidden, unnamed, and no tab stop when decorative", () => {
    const { container } = render(<SeverityBar counts={TESTBED_COUNTS} caption={CAPTION} decorative />);

    const bar = container.querySelector("[aria-hidden='true']");
    expect(bar).not.toBeNull();
    expect(bar).not.toHaveAttribute("role");
    expect(bar).not.toHaveAttribute("aria-label");
    expect(bar).not.toHaveAttribute("tabindex");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("measures a tall bar that first had nothing to draw, and labels its blocks by that width", () => {
    mockOffsetWidth(() => HIGH_VOLUME_BAR_WIDTHS[0].width);
    const { rerender } = render(<SeverityBar counts={NO_FINDING_COUNTS} caption={CAPTION} form="tall" />);

    rerender(<SeverityBar counts={HIGH_VOLUME_COUNTS} caption={CAPTION} form="tall" />);

    expect(screen.getByRole("img")).toHaveTextContent(LABELS_AT_603);
  });

  it("labels its blocks again when its width changes: at 120 px only Critical and High keep a label", () => {
    const observers = stubResizeObserver();
    let width: number = HIGH_VOLUME_BAR_WIDTHS[0].width;
    mockOffsetWidth(() => width);
    render(<SeverityBar counts={HIGH_VOLUME_COUNTS} caption={CAPTION} form="tall" />);
    expect(screen.getByRole("img")).toHaveTextContent(LABELS_AT_603);

    width = 120;
    act(() => observers.callbacks.forEach((callback) => callback([], {} as ResizeObserver)));

    expect(screen.getByRole("img")).toHaveTextContent(/^C 212H 1,604$/);
  });

  it("rounds a tall bar and each of its blocks by 4 px in both themes, whatever the theme's radius", () => {
    render(<SeverityBar counts={TESTBED_COUNTS} caption={CAPTION} form="tall" />);

    const bar = screen.getByRole("img", { name: NAME });
    expect(bar).toHaveClass("rounded-[4px]");
    for (const block of bar.children) expect(block).toHaveClass("rounded-[4px]");
  });

  it("lays its blocks out on its share of a list's scale", () => {
    mockOffsetWidth(() => 2 * HIGH_VOLUME_BAR_WIDTHS[0].width);
    render(<SeverityBar counts={HIGH_VOLUME_COUNTS} caption={CAPTION} form="tall" max={2 * 4800} />);

    const bar = screen.getByRole("img");
    expect(bar).toHaveStyle({ width: "50%" });
    expect(bar).toHaveTextContent(LABELS_AT_603);
  });

  it("draws nothing for a total of 0", () => {
    const { container } = render(<SeverityBar counts={NO_FINDING_COUNTS} caption={CAPTION} />);

    expect(container).toBeEmptyDOMElement();
  });
});

describe("a linked bar", () => {
  const linkFor = (severity: string) => ({
    href: `https://example.test/${severity}`,
    linkLabel: "vulnerabilities in this Environment",
  });

  it("is a labelled group, not an image, with a link per block named from its text", () => {
    render(<SeverityBar counts={TESTBED_COUNTS} caption={CAPTION} form="tall" linkFor={linkFor} />);

    const group = screen.getByRole("group", { name: NAME });
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    // jsdom has no layout: Critical and High keep their floor and print their letter, the others print nothing.
    expect(
      within(group)
        .getAllByRole("link")
        .map((link) => link.getAttribute("aria-label"))
    ).toEqual([
      "C 3, Critical 3, vulnerabilities in this Environment",
      "H 4, High 4, vulnerabilities in this Environment",
      "Medium 4, vulnerabilities in this Environment",
      "Low 1, vulnerabilities in this Environment",
      "Info 21, vulnerabilities in this Environment",
    ]);
    expect(group).not.toHaveAttribute("tabindex");
  });

  it("gives Critical and High their floor in a tall bar, and the others the tall minimum", () => {
    render(<SeverityBar counts={TESTBED_COUNTS} caption={CAPTION} form="tall" linkFor={linkFor} />);

    const [critical, high, medium] = screen.getAllByRole("link");
    expect(critical).toHaveStyle({ minWidth: `${LABEL_FLOOR_PX}px` });
    expect(high).toHaveStyle({ minWidth: `${LABEL_FLOOR_PX}px` });
    expect(medium).toHaveStyle({ minWidth: `${MIN_BLOCK_PX.tall}px` });
  });

  it("draws no link when decorative", () => {
    render(<SeverityBar counts={TESTBED_COUNTS} caption={CAPTION} linkFor={linkFor} decorative />);

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("describes the focused block link by the tooltip, which names every block", async () => {
    render(<SeverityBar counts={TESTBED_COUNTS} caption={CAPTION} form="tall" linkFor={linkFor} />);

    const medium = screen.getAllByRole("link")[2];
    act(() => medium.focus());

    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip).toHaveTextContent("Critical 3 · High 4 · Medium 4 · Low 1 · Info 21");
    expect(medium).toHaveAttribute("aria-describedby", tooltip.id);
  });
});
