import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NO_FINDING_COUNTS, totalOf, type FindingsSummaryPart } from "@my-project/shared";
import { describe, expect, it, vi } from "vitest";
import { SeverityTiles, SummaryBlock, TilesSkeleton } from ".";
import { blockFigures } from "./tiles";

function part(counts: Partial<FindingsSummaryPart["counts"]>, truncated = false) {
  const all = { ...NO_FINDING_COUNTS, ...counts };
  return { counts: all, total: totalOf(all), truncated };
}

function renderBlock(
  counts: Partial<FindingsSummaryPart["counts"]>,
  { pressed, truncated = false }: { pressed?: "Critical" | "High" | "Info"; truncated?: boolean } = {}
) {
  const onPress = vi.fn();
  const onShowAll = vi.fn();
  render(
    <SummaryBlock caption="Runtime · Trivy Operator Scan · all containers in view">
      {(captionId) => (
        <SeverityTiles
          captionId={captionId}
          figures={blockFigures(part(counts, truncated), { pressed })}
          findingState="active"
          pressed={pressed}
          onPress={onPress}
          onShowAll={onShowAll}
        />
      )}
    </SummaryBlock>
  );
  return { onPress, onShowAll };
}

describe("SeverityTiles", () => {
  it("names the row by its caption and each tile by its text", () => {
    renderBlock({ Critical: 34, High: 5 });

    const group = screen.getByRole("group", { name: "Runtime · Trivy Operator Scan · all containers in view" });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Critical 34" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "High 5" })).toBeInTheDocument();
    expect(screen.getByText("Active findings")).toBeInTheDocument();
  });

  it("reports a press with the severity of the tile, and never presses the total", async () => {
    const { onPress } = renderBlock({ Critical: 34, High: 5 });

    await userEvent.click(screen.getByRole("button", { name: "High 5" }));

    expect(onPress).toHaveBeenCalledExactlyOnceWith("High");
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });

  it("marks the pressed tile and offers Show all severities beside the total, which clears it", async () => {
    const { onShowAll } = renderBlock({ Critical: 34, High: 5 }, { pressed: "High" });

    expect(screen.getByRole("button", { name: "High 5" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Critical 34" })).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(screen.getByRole("button", { name: "Show all severities" }));

    expect(onShowAll).toHaveBeenCalledOnce();
  });

  it("clears the selection from the pressed tile as well, and moves focus to the block the control left", async () => {
    const { onPress, onShowAll } = renderBlock({ Critical: 34, High: 5 }, { pressed: "High" });
    const group = screen.getByRole("group", { name: "Runtime · Trivy Operator Scan · all containers in view" });

    await userEvent.click(screen.getByRole("button", { name: "Show all severities" }));
    expect(group).toHaveFocus();

    await userEvent.click(screen.getByRole("button", { name: "High 5" }));
    expect(onShowAll).toHaveBeenCalledTimes(2);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("offers no Show all severities while no tile is pressed", () => {
    renderBlock({ Critical: 34, High: 5 });

    expect(screen.queryByRole("button", { name: "Show all severities" })).not.toBeInTheDocument();
  });

  it("keeps the tile of a pressed severity with no finding, muted, with the figure 0", () => {
    renderBlock({ Critical: 3 }, { pressed: "Info" });

    expect(screen.getByRole("button", { name: "Info 0" })).toHaveAttribute("aria-pressed", "true");
  });

  it("draws one static tile, a figure and no button, when one severity has findings and none is pressed", () => {
    renderBlock({ High: 1 });

    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByRole("group")).toHaveTextContent("High 1");
    expect(screen.queryByText("Active finding")).not.toBeInTheDocument();
  });

  it("mutes the figure of a lone static tile for Medium, Low and Info, as for a toggle tile", () => {
    renderBlock({ Low: 4 });
    expect(screen.getByText("4")).toHaveClass("text-muted-foreground");
  });

  it("keeps the figure of a lone static tile for Critical and High at the text colour", () => {
    renderBlock({ High: 4 });
    expect(screen.getByText("4")).not.toHaveClass("text-muted-foreground");
  });

  it("reads a cut list as floors: the total and the severity at the cut", () => {
    renderBlock({ Critical: 12, High: 488 }, { truncated: true });

    expect(screen.getByRole("button", { name: "High 488+" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Critical 12" })).toBeInTheDocument();
    expect(screen.getByText("500+")).toBeInTheDocument();
  });

  it("tells the one pressed severity of a cut list that nothing was counted below the cut: a dash, not 0", () => {
    renderBlock({ Critical: 120, High: 380 }, { pressed: "Info", truncated: true });

    expect(screen.getByRole("button", { name: "Info —" })).toBeInTheDocument();
  });
});

describe("TilesSkeleton", () => {
  it("says it is loading to a screen reader and hides its shapes", () => {
    render(<TilesSkeleton />);

    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Loading...")).toBeInTheDocument();
  });
});
