import { DEFECTDOJO_SEVERITIES } from "@my-project/shared";
import { describe, expect, it } from "vitest";
import { HIGH_VOLUME_BAR_WIDTHS, HIGH_VOLUME_COUNTS } from "../__fixtures__/severityCounts";
import {
  BLOCK_GAP_PX,
  barShare,
  blockLabel,
  compactNumber,
  labelFloor,
  labelWidth,
  layoutBlocks,
  LABEL_FLOOR_PX,
  MIN_BLOCK_PX,
} from "./layout";

const HIGH_VOLUME = DEFECTDOJO_SEVERITIES.map((severity) => HIGH_VOLUME_COUNTS[severity]);
const GAPS = BLOCK_GAP_PX * (HIGH_VOLUME.length - 1);

/** The widths of a tall labelled bar of `HIGH_VOLUME_COUNTS`: Critical and High on their floor, the others the minimum. */
const tallHighVolume = (width: number) => {
  const floors = DEFECTDOJO_SEVERITIES.map((severity, index) =>
    index < 2 ? labelFloor({ label: severity, value: HIGH_VOLUME[index] }, LABEL_FLOOR_PX) : MIN_BLOCK_PX.tall
  );
  return layoutBlocks(HIGH_VOLUME, floors, width - GAPS);
};

describe("compactNumber", () => {
  it.each([
    [0, "0"],
    [212, "212"],
    [1604, "1,604"],
    [9999, "9,999"],
    [10_000, "10k"],
    [12_345, "12k"],
    [999_499, "999k"],
    [999_500, "1.0M"],
    [1_000_000, "1.0M"],
    [1_250_000, "1.3M"],
  ])("prints %i as %s", (value, expected) => {
    expect(compactNumber(value)).toBe(expected);
  });
});

describe("blockLabel", () => {
  const critical = (value: number) => ({ label: "Critical", value });

  it("prints the word and the count where they fit: 7 px a character and 4 px", () => {
    expect(labelWidth("Critical 3")).toBe(74);
    expect(blockLabel(critical(3), labelWidth("Critical 3"))).toBe("Critical 3");
  });

  it("falls back to the letter and the count", () => {
    expect(blockLabel(critical(3), labelWidth("Critical 3") - 1)).toBe("C 3");
    expect(blockLabel(critical(212), labelWidth("C 212"))).toBe("C 212");
  });

  it("prints nothing in a block too narrow for the letter", () => {
    expect(blockLabel(critical(212), labelWidth("C 212") - 1)).toBe("");
  });

  it("prints counts in the compact number", () => {
    expect(blockLabel({ label: "High", value: 1604 }, 200)).toBe("High 1,604");
    expect(blockLabel({ label: "Info", value: 12_345 }, 200)).toBe("Info 12k");
  });
});

describe("labelFloor", () => {
  it("is LABEL_FLOOR_PX where the letter form fits in it", () => {
    expect(labelFloor({ label: "Critical", value: 212 }, LABEL_FLOOR_PX)).toBe(LABEL_FLOOR_PX);
  });

  it("widens to what the letter form needs, so that a count of 1,000 and more prints too", () => {
    const floor = labelFloor({ label: "Critical", value: 1604 }, LABEL_FLOOR_PX);

    expect(floor).toBeGreaterThan(LABEL_FLOOR_PX);
    expect(blockLabel({ label: "Critical", value: 1604 }, floor)).toBe("C 1,604");
  });
});

describe("layoutBlocks", () => {
  it("shares the width by value", () => {
    expect(layoutBlocks([1, 3], [MIN_BLOCK_PX.thin, MIN_BLOCK_PX.thin], 400)).toEqual([100, 300]);
  });

  it("keeps a block at its minimum: thin and tall", () => {
    expect(layoutBlocks([1, 10_000], [MIN_BLOCK_PX.thin, MIN_BLOCK_PX.thin], 300)[0]).toBe(MIN_BLOCK_PX.thin);
    expect(layoutBlocks([1, 10_000], [MIN_BLOCK_PX.tall, MIN_BLOCK_PX.tall], 300)[0]).toBe(MIN_BLOCK_PX.tall);
  });

  it("takes the width a floor adds from the other blocks in proportion", () => {
    expect(layoutBlocks([212, 4588], [LABEL_FLOOR_PX, MIN_BLOCK_PX.tall], 700)).toEqual([LABEL_FLOOR_PX, 660]);
  });

  it.each(HIGH_VOLUME_BAR_WIDTHS)(
    "draws the Critical block of a $width px tall bar at $critical px, within 1 px",
    ({ width, critical }) => {
      expect(Math.abs(tallHighVolume(width)[0] - critical)).toBeLessThanOrEqual(1);
    }
  );

  it.each(HIGH_VOLUME_BAR_WIDTHS)("prints C 212 and High 1,604 at $width px", ({ width }) => {
    const widths = tallHighVolume(width);
    const labels = [0, 1].map((index) =>
      blockLabel({ label: DEFECTDOJO_SEVERITIES[index], value: HIGH_VOLUME[index] }, widths[index])
    );

    expect(labels).toEqual(["C 212", "High 1,604"]);
  });

  it("keeps true proportions without a floor: a thin bar", () => {
    const width = HIGH_VOLUME_BAR_WIDTHS[0].width;
    const widths = layoutBlocks(
      HIGH_VOLUME,
      HIGH_VOLUME.map(() => MIN_BLOCK_PX.thin),
      width - GAPS
    );
    const total = HIGH_VOLUME.reduce((sum, value) => sum + value, 0);

    expect(widths[0]).toBeCloseTo(((width - GAPS) * HIGH_VOLUME[0]) / total, 5);
  });
});

describe("barShare", () => {
  it("is the share of the largest total of the list", () => {
    expect(barShare(1, 9)).toBeCloseTo(1 / 9);
    expect(barShare(9, 9)).toBe(1);
  });

  it("is at least 2 percent for a total above 0, at most the whole width, and the whole width alone", () => {
    expect(barShare(1, 1000)).toBe(0.02);
    expect(barShare(0, 1000)).toBe(0);
    expect(barShare(12, 9)).toBe(1);
    expect(barShare(5, undefined)).toBe(1);
  });
});
