import { describe, expect, it } from "vitest";
import {
  getSeedBasis,
  getAvailableWidth,
  getTableFloor,
  getColumnMinWidth,
  isColumnResizable,
  getSeedColumnWidth,
  resolveColumnWidths,
  StoredColumnWidths,
} from "./columnWidths";
import { TABLE_WIDTH_DEFAULTS } from "./constants";
import { TableColumn } from "./types";
import { Row, column } from "./testUtils";

const NO_PINS: ReadonlySet<string> = new Set();

/** Column sets whose baseWidths do not total 100. This one sums to 97. */
const pipelineRuns = [
  column("run", 16),
  column("status", 8),
  column("pipeline", 12),
  column("codebase", 10),
  column("branch", 8),
  column("pr", 5),
  column("author", 5),
  column("type", 6),
  column("startedAt", 10),
  column("time", 7),
  column("diagram", 5),
  column("actions", 5),
];

const sumOf = (widths: Record<string, number>, columns: TableColumn<Row>[]) =>
  columns.filter((c) => c.cell.show !== false).reduce((total, c) => total + widths[c.id], 0);

describe("getSeedBasis", () => {
  it("floors at TABLE_MIN_WIDTH", () => {
    expect(getSeedBasis(0, TABLE_WIDTH_DEFAULTS.TABLE_MIN_WIDTH)).toBe(1360);
    expect(getSeedBasis(900, TABLE_WIDTH_DEFAULTS.TABLE_MIN_WIDTH)).toBe(1360);
  });

  it("uses the container width above the floor", () => {
    expect(getSeedBasis(2200, TABLE_WIDTH_DEFAULTS.TABLE_MIN_WIDTH)).toBe(2200);
  });

  it("floors at the table's own floor when it sets one", () => {
    expect(getSeedBasis(0, 680)).toBe(680);
    expect(getSeedBasis(792, 680)).toBe(792);
    expect(getSeedBasis(500, 680)).toBe(680);
  });

  it("falls back to the floor for non-finite input", () => {
    expect(getSeedBasis(NaN, TABLE_WIDTH_DEFAULTS.TABLE_MIN_WIDTH)).toBe(1360);
    expect(getSeedBasis(Infinity, TABLE_WIDTH_DEFAULTS.TABLE_MIN_WIDTH)).toBe(1360);
    expect(getSeedBasis(-500, TABLE_WIDTH_DEFAULTS.TABLE_MIN_WIDTH)).toBe(1360);
  });
});

describe("getTableFloor", () => {
  it("adds the floors of the shown columns to the leading ones", () => {
    const columns = [
      column("scan", 28, { minWidth: 160 }),
      column("branch", 14, { minWidth: 72 }),
      column("tag", 18, { minWidth: 120, show: false }),
      column("plain", 10),
    ];

    expect(getTableFloor(columns, { expand: true })).toBe(
      TABLE_WIDTH_DEFAULTS.EXPAND_COLUMN + 160 + 72 + TABLE_WIDTH_DEFAULTS.MIN
    );
    expect(getTableFloor(columns, {})).toBe(160 + 72 + TABLE_WIDTH_DEFAULTS.MIN);
  });
});

describe("getAvailableWidth", () => {
  it("subtracts only the leading columns that are shown", () => {
    expect(getAvailableWidth(1360, {})).toBe(1360);
    expect(getAvailableWidth(1360, { expand: true })).toBe(1320);
    expect(getAvailableWidth(1360, { selection: true })).toBe(1320);
    expect(getAvailableWidth(1360, { expand: true, selection: true })).toBe(1280);
  });
});

describe("getColumnMinWidth", () => {
  it("defaults to MIN", () => {
    expect(getColumnMinWidth(column("a", 10))).toBe(TABLE_WIDTH_DEFAULTS.MIN);
  });

  it("lets an explicit minWidth win in both directions", () => {
    expect(getColumnMinWidth(column("a", 10, { minWidth: 200 }))).toBe(200);
    expect(getColumnMinWidth(column("a", 10, { minWidth: 20 }))).toBe(20);
  });
});

describe("isColumnResizable", () => {
  it("is true for an ordinary column, including the last one", () => {
    expect(isColumnResizable(column("actions", 5))).toBe(true);
  });

  it("is false when hidden, opted out, or spanning", () => {
    expect(isColumnResizable(column("a", 10, { show: false }))).toBe(false);
    expect(isColumnResizable(column("a", 10, { resizable: false }))).toBe(false);
    expect(isColumnResizable(column("a", 10, { props: { colSpan: 2 } }))).toBe(false);
  });

  it("treats colSpan 1 as ordinary", () => {
    expect(isColumnResizable(column("a", 10, { props: { colSpan: 1 } }))).toBe(true);
  });
});

describe("getSeedColumnWidth", () => {
  it("is a share of the given total, not of 100", () => {
    expect(getSeedColumnWidth(column("run", 16), 97, 1360)).toBe(224);
    expect(getSeedColumnWidth(column("run", 16), 100, 1360)).toBe(218);
  });

  it("scales with the available width", () => {
    expect(getSeedColumnWidth(column("run", 16), 97, 2200)).toBe(363);
  });

  it("clamps to the column floor", () => {
    expect(getSeedColumnWidth(column("pr", 1), 500, 1360)).toBe(TABLE_WIDTH_DEFAULTS.MIN);
  });

  it("returns the floor when the total is zero", () => {
    expect(getSeedColumnWidth(column("a", 0), 0, 1360)).toBe(TABLE_WIDTH_DEFAULTS.MIN);
  });
});

describe("resolveColumnWidths", () => {
  const sixColumns = [
    column("scan", 28),
    column("branch", 14),
    column("findings", 18),
    column("figures", 14),
    column("tag", 18),
    column("uploaded", 16),
  ];

  it.each([752, 886, 1000, 1160, 1360, 1640, 2280, 3046])(
    "fills %i px to the pixel, whatever each width rounds to",
    (available) => {
      expect(sumOf(resolveColumnWidths(sixColumns, undefined, available, NO_PINS), sixColumns)).toBe(available);
    }
  );

  it("fills the available width when every share rounds up and the widest column sits near its floor", () => {
    const near = ["a", "b", "c", "d"].map((id) => column(id, 1, { minWidth: 100 }));

    expect(sumOf(resolveColumnWidths(near, undefined, 402, NO_PINS), near)).toBe(402);
  });

  it("gives the rounding difference to the widest column", () => {
    const thirds = [
      column("a", 1, { minWidth: 10 }),
      column("b", 1, { minWidth: 10 }),
      column("c", 1, { minWidth: 10 }),
    ];

    expect(resolveColumnWidths(thirds, undefined, 101, NO_PINS)).toEqual({ a: 35, b: 33, c: 33 });
  });

  it("keeps every column at its floor when the floors alone exceed the available width", () => {
    const floored = [column("a", 10, { minWidth: 100 }), column("b", 10, { minWidth: 100 })];

    expect(resolveColumnWidths(floored, undefined, 199, NO_PINS)).toEqual({ a: 100, b: 100 });
  });

  it.each([440, 460, 520])(
    "fills %i px when a share falls under its floor: that column takes its floor, the others share the rest",
    (available) => {
      const level = [
        column("scan", 28, { minWidth: 160 }),
        column("branch", 14, { minWidth: 72 }),
        column("findings", 18, { minWidth: 96 }),
        column("figures", 14, { minWidth: 112 }),
      ];

      const widths = resolveColumnWidths(level, undefined, available, NO_PINS);

      expect(sumOf(widths, level)).toBe(available);
      expect(widths.figures).toBe(112);
      for (const { id, cell } of level) {
        expect(widths[id]).toBeGreaterThanOrEqual(cell.minWidth ?? 0);
      }
    }
  );

  it("fills the available width for a set summing to 97", () => {
    const widths = resolveColumnWidths(pipelineRuns, undefined, 1360, NO_PINS);
    expect(sumOf(widths, pipelineRuns)).toBeCloseTo(1360, -1);
  });

  it("fills the available width for a set summing to 58", () => {
    const pods = [column("name", 20), column("namespace", 15), column("status", 10), column("age", 13)];
    const widths = resolveColumnWidths(pods, undefined, 1360, NO_PINS);
    expect(sumOf(widths, pods)).toBeCloseTo(1360, -1);
    // The regression this normalisation exists for: `age` must stay ~22%, not balloon.
    expect(widths.age / 1360).toBeCloseTo(13 / 58, 2);
  });

  it("fills the available width for a set summing to 153", () => {
    const sca = [column("name", 40), column("version", 33), column("risk", 30), column("epss", 30), column("pv", 20)];
    const widths = resolveColumnWidths(sca, undefined, 1360, NO_PINS);
    expect(sumOf(widths, sca)).toBeCloseTo(1360, -1);
    expect(widths.pv).toBeGreaterThan(TABLE_WIDTH_DEFAULTS.MIN);
  });

  it("holds a pinned width while the rest split what is left", () => {
    const pinned = new Set(["run"]);
    const previous = { run: 300 };
    const widths = resolveColumnWidths(pipelineRuns, undefined, 1360, pinned, previous);

    expect(widths.run).toBe(300);
    expect(sumOf(widths, pipelineRuns)).toBeCloseTo(1360, -1);
  });

  it("still fills the available width when column floors bind beside a pinned column", () => {
    const pinned = new Set(["run"]);
    const widths = resolveColumnWidths(pipelineRuns, undefined, 1360, pinned, { run: 600 });

    expect(widths.run).toBe(600);
    expect(widths.pr).toBe(TABLE_WIDTH_DEFAULTS.MIN);
    expect(sumOf(widths, pipelineRuns)).toBe(1360);
  });

  it("overshoots the available width only when the floors of the unpinned columns exceed what is left", () => {
    const pinned = new Set(["run"]);
    const widths = resolveColumnWidths(pipelineRuns, undefined, 1360, pinned, { run: 700 });

    expect(widths.pr).toBe(TABLE_WIDTH_DEFAULTS.MIN);
    expect(sumOf(widths, pipelineRuns)).toBe(700 + 11 * TABLE_WIDTH_DEFAULTS.MIN);
  });

  it("treats a persisted width as pinned", () => {
    const saved: StoredColumnWidths = { run: { width: 600 } };
    const widths = resolveColumnWidths(pipelineRuns, saved, 1360, NO_PINS);
    expect(widths.run).toBe(600);
  });

  it("floors the unpinned columns when the pinned widths leave nothing", () => {
    const pinned = new Set(["run"]);
    const widths = resolveColumnWidths(pipelineRuns, undefined, 1360, pinned, { run: 4000 });

    expect(widths.run).toBe(4000);
    expect(widths.status).toBe(TABLE_WIDTH_DEFAULTS.MIN);
  });

  it("handles every column being pinned", () => {
    const pinned = new Set(pipelineRuns.map((c) => c.id));
    const previous = Object.fromEntries(pipelineRuns.map((c) => [c.id, 100]));
    const widths = resolveColumnWidths(pipelineRuns, undefined, 1360, pinned, previous);

    expect(sumOf(widths, pipelineRuns)).toBe(1200);
  });

  it("clamps a persisted width below the floor", () => {
    const saved: StoredColumnWidths = { run: { width: 5 } };
    const widths = resolveColumnWidths(pipelineRuns, saved, 1360, NO_PINS);
    expect(widths.run).toBe(TABLE_WIDTH_DEFAULTS.MIN);
  });

  it("clamps a persisted width above MAX", () => {
    const saved: StoredColumnWidths = { run: { width: 99999 } };
    const widths = resolveColumnWidths(pipelineRuns, saved, 1360, NO_PINS);
    expect(widths.run).toBe(TABLE_WIDTH_DEFAULTS.MAX);
  });

  it.each([
    ["NaN", NaN],
    ["negative", -100],
    ["zero", 0],
    ["Infinity", Infinity],
    ["a string", "300" as unknown as number],
  ])("discards a persisted width that is %s and seeds normally", (_label, width) => {
    const saved: StoredColumnWidths = { run: { width } };
    const widths = resolveColumnWidths(pipelineRuns, saved, 1360, NO_PINS);

    // A corrupt entry must not leave a floor-width sliver.
    expect(widths.run).toBe(resolveColumnWidths(pipelineRuns, undefined, 1360, NO_PINS).run);
    expect(sumOf(widths, pipelineRuns)).toBeCloseTo(1360, -1);
  });

  it("ignores a persisted entry for a column that no longer exists", () => {
    const saved: StoredColumnWidths = { ghost: { width: 900 } };
    const widths = resolveColumnWidths(pipelineRuns, saved, 1360, NO_PINS);

    expect(widths.ghost).toBeUndefined();
    expect(sumOf(widths, pipelineRuns)).toBeCloseTo(1360, -1);
  });

  it("redistributes a hidden column's share and keeps its own width", () => {
    const columns = pipelineRuns.map((c) => (c.id === "pipeline" ? column("pipeline", 12, { show: false }) : c));
    const widths = resolveColumnWidths(columns, undefined, 1360, NO_PINS);

    expect(sumOf(widths, columns)).toBeCloseTo(1360, -1);
    expect(widths.pipeline).toBeGreaterThan(0);
    expect(widths.run).toBeGreaterThan(resolveColumnWidths(pipelineRuns, undefined, 1360, NO_PINS).run);
  });

  it("subtracts leading columns through the available width", () => {
    const available = getAvailableWidth(getSeedBasis(1360, TABLE_WIDTH_DEFAULTS.TABLE_MIN_WIDTH), {
      expand: true,
      selection: true,
    });
    const widths = resolveColumnWidths(pipelineRuns, undefined, available, NO_PINS);

    expect(sumOf(widths, pipelineRuns)).toBeCloseTo(1280, -1);
  });
});
