import { formatCount } from "@/core/utils/format/count";

/** The surface gap between the blocks of a thin, dense or tall bar, in px. */
export const BLOCK_GAP_PX = 2;

/** The narrowest a block with a value draws, in px. */
export const MIN_BLOCK_PX = { thin: 2, tall: 3 } as const;

/**
 * The floor of a Critical or High block in a tall labelled bar, in px; `labelFloor` widens it to what the block's
 * letter form needs, so that its count always prints. It over-states a tiny share: the tooltip and the name keep the
 * exact figure. Thin bars have no floor.
 */
export const LABEL_FLOOR_PX = 40;

/** One character of a block label (`text-xs font-semibold tabular-nums` in the bar) and the slack around it, in px. */
const CHAR_PX = 7;
const LABEL_SLACK_PX = 4;

/** The narrowest share of the width a bar with a total above 0 takes on a shared scale. */
const MIN_SHARE = 0.02;

/** The width a block needs to print `text`. */
export function labelWidth(text: string): number {
  return text.length * CHAR_PX + LABEL_SLACK_PX;
}

/**
 * A count in a bar label: the digits with a thousands comma below 10,000 ("9,999"), whole thousands from 10,000
 * ("12k"), millions with one decimal from 999,500 ("1.0M"), where whole thousands would print "1000k".
 */
export function compactNumber(value: number): string {
  if (value < 10_000) return formatCount(value);
  if (value < 999_500) return `${Math.round(value / 1000)}k`;
  return `${(Math.round(value / 100_000) / 10).toFixed(1)}M`;
}

interface LabelledPart {
  label: string;
  value: number;
}

const letterLabel = ({ label, value }: LabelledPart) => `${label.charAt(0)} ${compactNumber(value)}`;

/** The label of a block `width` px wide: "Critical 212", else "C 212", else nothing. */
export function blockLabel(part: LabelledPart, width: number): string {
  const word = `${part.label} ${compactNumber(part.value)}`;
  if (width >= labelWidth(word)) return word;
  const letter = letterLabel(part);
  return width >= labelWidth(letter) ? letter : "";
}

/** The floor of a labelled block with a `minWidth`: that width, or what its letter form needs, the larger. */
export function labelFloor(part: LabelledPart, minWidth: number): number {
  return Math.max(minWidth, labelWidth(letterLabel(part)));
}

/**
 * The widths of the blocks of a bar `available` px wide, gaps left out, as the flex row draws them: shares of the
 * width by value; a block under its floor takes the floor, and the others share what is left by value.
 */
export function layoutBlocks(values: readonly number[], floors: readonly number[], available: number): number[] {
  const pinned = new Set<number>();
  let widths: number[] = [];
  let changed = true;

  while (changed) {
    changed = false;
    const free = available - [...pinned].reduce((sum, index) => sum + floors[index], 0);
    const freeValue = values.reduce((sum, value, index) => (pinned.has(index) ? sum : sum + value), 0);
    widths = values.map((value, index) =>
      pinned.has(index) ? floors[index] : freeValue > 0 ? (Math.max(0, free) * value) / freeValue : 0
    );
    widths.forEach((width, index) => {
      if (!pinned.has(index) && width < floors[index]) {
        pinned.add(index);
        changed = true;
      }
    });
  }

  return widths;
}

/**
 * The share of the width a bar takes on a scale shared by a list (`max`, its largest total), at least `MIN_SHARE`
 * for a total above 0 and at most the whole width. Without a shared scale, the whole width.
 */
export function barShare(total: number, max: number | undefined): number {
  if (!max || max <= 0) return 1;
  return total > 0 ? Math.min(1, Math.max(total / max, MIN_SHARE)) : 0;
}
