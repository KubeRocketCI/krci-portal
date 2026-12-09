import { NO_FINDING_COUNTS, totalOf, type FindingsSummaryPart, type SeverityCounts } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import {
  blockFigures,
  cleanSentence,
  formatFigure,
  isBlockDimmed,
  isTilePressed,
  nextSelection,
  pressedSeverityOf,
  summaryCaption,
  totalLabel,
} from "./tiles";

function part(found: Partial<SeverityCounts>, truncated = false): FindingsSummaryPart {
  const all: SeverityCounts = { ...NO_FINDING_COUNTS, ...found };
  return {
    scanType: "Trivy Operator Scan",
    state: "data",
    counts: all,
    total: totalOf(all),
    lastUpload: null,
    truncated,
  };
}

const severities = (figures: ReturnType<typeof blockFigures>) => figures.tiles.map((tile) => tile.severity);

describe("the figures of a block of tiles", () => {
  it("draws a tile for each severity that has findings, most severe first, after the total", () => {
    const figures = blockFigures(part({ Info: 2, Critical: 34, Medium: 5 }), {});

    expect(severities(figures)).toEqual(["Critical", "Medium", "Info"]);
    expect(figures.tiles.map((tile) => tile.count)).toEqual([34, 5, 2]);
    expect(figures.total).toEqual({ count: 41, atLeast: false });
    expect(figures.single).toBe(false);
  });

  it("draws no tile for a severity with no finding, and no total when nothing is found", () => {
    const figures = blockFigures(part({}), {});

    expect(figures.tiles).toEqual([]);
    expect(figures.total).toBeNull();
  });

  it("keeps the tile of a pressed severity that has no finding, with the figure 0 so the filter can be cleared", () => {
    const figures = blockFigures(part({ High: 3 }), { pressed: "Low" });

    expect(figures.tiles).toEqual([
      { severity: "High", count: 3, atLeast: false },
      { severity: "Low", count: 0, atLeast: false },
    ]);
    expect(figures.total).toEqual({ count: 3, atLeast: false });
  });

  it("draws one static tile and no total when exactly one severity has findings and none is pressed", () => {
    const figures = blockFigures(part({ High: 1 }), {});

    expect(figures.single).toBe(true);
    expect(figures.tiles).toEqual([{ severity: "High", count: 1, atLeast: false }]);
    expect(figures.total).toBeNull();
  });

  it("keeps the only severity of a block a button where a press selects the scan: it is how the list narrows to it", () => {
    const figures = blockFigures(part({ High: 1 }), { scoped: true });

    expect(figures.single).toBe(false);
    expect(figures.tiles).toEqual([{ severity: "High", count: 1, atLeast: false }]);
    expect(figures.total).toEqual({ count: 1, atLeast: false });
  });

  it("draws the tile and the total again once the only severity is pressed: a press has to be undone", () => {
    const figures = blockFigures(part({ High: 7 }), { pressed: "High" });

    expect(figures.single).toBe(false);
    expect(figures.tiles).toEqual([{ severity: "High", count: 7, atLeast: false }]);
    expect(figures.total).toEqual({ count: 7, atLeast: false });
  });

  describe("of a list cut at the most severe rows", () => {
    it("reads the total as a floor and the least severe severity that has a row as a floor, the others as they are", () => {
      const figures = blockFigures(part({ Critical: 12, High: 488 }, true), {});

      expect(figures.total).toEqual({ count: 500, atLeast: true });
      expect(figures.tiles).toEqual([
        { severity: "Critical", count: 12, atLeast: false },
        { severity: "High", count: 488, atLeast: true },
      ]);
    });

    it("draws no tile below the cut: those severities are not counted, so they are not 0", () => {
      const figures = blockFigures(part({ Critical: 500 }, true), {});

      expect(severities(figures)).toEqual(["Critical"]);
    });

    it("draws the only severity as a static tile, whose figure the total would repeat", () => {
      const figures = blockFigures(part({ Critical: 500 }, true), {});

      expect(figures.single).toBe(true);
      expect(figures.tiles).toEqual([{ severity: "Critical", count: 500, atLeast: true }]);
      expect(figures.total).toBeNull();
    });

    it("shows a pressed severity below the cut with no figure rather than 0: nothing was counted there", () => {
      const figures = blockFigures(part({ Critical: 120, High: 380 }, true), { pressed: "Info" });

      expect(figures.tiles.at(-1)).toEqual({ severity: "Info", count: null, atLeast: false });
    });

    it("shows a pressed severity above the cut as 0: the read is most severe first, so every row of it was read", () => {
      const figures = blockFigures(part({ High: 500 }, true), { pressed: "Critical" });

      expect(figures.tiles[0]).toEqual({ severity: "Critical", count: 0, atLeast: false });
    });

    it("reads the total of a cut list that holds fewer rows than the limit: closed-test rows were among the most severe", () => {
      const figures = blockFigures(part({ Critical: 3, High: 200 }, true), {});

      expect(figures.total).toEqual({ count: 203, atLeast: true });
      expect(figures.tiles.at(-1)).toEqual({ severity: "High", count: 200, atLeast: true });
    });
  });
});

describe("the figure of a tile", () => {
  it.each([
    [{ count: 34, atLeast: false }, "34"],
    [{ count: 1604, atLeast: false }, "1,604"],
    [{ count: 500, atLeast: true }, "500+"],
    [{ count: 0, atLeast: false }, "0"],
    [{ count: null, atLeast: false }, "—"],
  ])("%j reads %s", (figure, text) => {
    expect(formatFigure(figure)).toBe(text);
  });
});

describe("the label of the total tile", () => {
  it.each([
    [988, "active", "Active findings"],
    [1, "active", "Active finding"],
    [5, "falsePositive", "False positive findings"],
    [1, "outOfScope", "Out of scope finding"],
    [2, "riskAccepted", "Risk accepted findings"],
    [2, "mitigated", "Mitigated findings"],
  ] as const)("%i under %s is %s", (total, state, label) => {
    expect(totalLabel(total, state)).toBe(label);
  });
});

describe("the caption of a block", () => {
  it("names the level, the scan and what the figures sum over", () => {
    expect(summaryCaption("code", "Semgrep JSON Report")).toBe(
      "Code · Semgrep JSON Report · all branches of the projects in view"
    );
    expect(summaryCaption("image", "Anchore Grype")).toBe(
      "Image · Anchore Grype · all branches of the projects in view"
    );
    expect(summaryCaption("runtime", "Trivy Operator Scan")).toBe(
      "Runtime · Trivy Operator Scan · all containers in view"
    );
  });

  it("says the figures are not narrowed by the search when the search has text", () => {
    expect(summaryCaption("runtime", "Trivy Operator Scan", true)).toBe(
      "Runtime · Trivy Operator Scan · all containers in view · not narrowed by search"
    );
  });
});

describe("the selection of the tiles", () => {
  it("shows a tile pressed when it holds the severity of the selection", () => {
    expect(isTilePressed({ severity: "High" }, "High")).toBe(true);
    expect(isTilePressed({ severity: "High" }, "Low")).toBe(false);
    expect(isTilePressed({}, "High")).toBe(false);
  });

  it("shows the tile of the scan that was pressed, not the same severity of the other scan", () => {
    const selection = { severity: "High", scanner: "Trivy Scan" } as const;

    expect(isTilePressed(selection, "High", "Trivy Scan")).toBe(true);
    expect(isTilePressed(selection, "High", "Anchore Grype")).toBe(false);
  });

  it("shows the severity pressed in both scans when the list holds both: a link carries no scan", () => {
    const selection = { severity: "High" } as const;

    expect(isTilePressed(selection, "High", "Trivy Scan")).toBe(true);
    expect(isTilePressed(selection, "High", "Anchore Grype")).toBe(true);
  });

  it("shows the selection in a block without a scan: the scan of the link outlives its sibling block", () => {
    const selection = { severity: "High", scanner: "Trivy Scan" } as const;

    expect(isTilePressed(selection, "High")).toBe(true);
    expect(pressedSeverityOf(selection)).toBe("High");
    expect(nextSelection(selection, "High")).toEqual({});
  });

  it("selects the severity and the scan of a tile that is not pressed", () => {
    expect(nextSelection({}, "High", "Trivy Scan")).toEqual({ severity: "High", scanner: "Trivy Scan" });
    expect(nextSelection({ severity: "Low", scanner: "Trivy Scan" }, "High", "Anchore Grype")).toEqual({
      severity: "High",
      scanner: "Anchore Grype",
    });
  });

  it("selects a severity alone where the level has one scan", () => {
    expect(nextSelection({}, "High")).toEqual({ severity: "High", scanner: undefined });
  });

  it("clears the selection on a second press of the tile", () => {
    expect(nextSelection({ severity: "High", scanner: "Trivy Scan" }, "High", "Trivy Scan")).toEqual({});
    expect(nextSelection({ severity: "High" }, "High")).toEqual({});
  });

  it("dims the block of the scan that was not pressed", () => {
    expect(isBlockDimmed({ severity: "High", scanner: "Trivy Scan" }, "Anchore Grype")).toBe(true);
    expect(isBlockDimmed({ severity: "High", scanner: "Trivy Scan" }, "Trivy Scan")).toBe(false);
    expect(isBlockDimmed({ severity: "High" }, "Trivy Scan")).toBe(false);
    expect(isBlockDimmed({}, "Trivy Scan")).toBe(false);
    expect(isBlockDimmed({ severity: "High", scanner: "Trivy Scan" })).toBe(false);
  });
});

describe("the severity a block shows as pressed", () => {
  it("is the severity of the selection, unless it belongs to the other scan's block", () => {
    expect(pressedSeverityOf({ severity: "High", scanner: "Trivy Scan" }, "Trivy Scan")).toBe("High");
    expect(pressedSeverityOf({ severity: "High", scanner: "Trivy Scan" }, "Anchore Grype")).toBeUndefined();
  });

  it("is in every block when the selection has no scan, and none when nothing is selected", () => {
    expect(pressedSeverityOf({ severity: "High" }, "Anchore Grype")).toBe("High");
    expect(pressedSeverityOf({ severity: "High" })).toBe("High");
    expect(pressedSeverityOf({}, "Trivy Scan")).toBeUndefined();
  });
});

describe("the sentence of a scope with no finding", () => {
  it("says no active finding for Active, and gives the date of the last upload when it has one", () => {
    expect(cleanSentence("active", null)).toBe("No active findings in this scope.");
    expect(cleanSentence("active", "2026-12-01T10:00:00Z")).toMatch(
      /^No active findings in this scope\. Last upload .*2026.*\.$/
    );
  });

  it.each([
    ["falsePositive", "No false positive findings in this scope."],
    ["outOfScope", "No out of scope findings in this scope."],
    ["riskAccepted", "No risk accepted findings in this scope."],
    ["mitigated", "No mitigated findings in this scope."],
  ] as const)("names the state %s", (state, sentence) => {
    expect(cleanSentence(state, null)).toBe(sentence);
  });

  it("prints no date for an upload it cannot read", () => {
    expect(cleanSentence("active", "not a date")).toBe("No active findings in this scope.");
  });
});
