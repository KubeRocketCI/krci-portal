import { cn } from "@/core/utils/classname";
import { getSeverityBadgeClasses, getSeverityFillClasses } from "../../constants/severity";

/** The two chip sizes of the security views: `sm` in rows, cells and cards, `md` on the level cards. */
export const CHIP_SIZE = {
  sm: "h-5 px-2 py-0 text-xs [&>svg]:size-3",
  md: "h-6 px-2.5 py-0 text-xs [&>svg]:size-3.5",
} as const;

export type ChipSize = keyof typeof CHIP_SIZE;

/** `soft`: the tinted chip with its hairline. `solid`: the fill, for the verdict of one target at Critical or High. */
export type ChipTone = "soft" | "solid";

/** The colours of a severity chip in `tone`; without a tone, the tint with no hairline. */
export function severityToneClass(severity: string, tone: ChipTone | undefined): string {
  if (tone === "solid") {
    const { fill, onFill } = getSeverityFillClasses(severity);
    return cn("border border-transparent", fill, onFill);
  }
  const classes = getSeverityBadgeClasses(severity);
  return tone === "soft" ? cn("border", classes.combined, classes.border) : classes.combined;
}

/**
 * The pointer delay of a security tooltip, in ms: in cards and blocks, and in table rows, where every row the cursor
 * crosses would open one. Focus opens a tooltip at once.
 */
export const CHIP_TOOLTIP_DELAY_MS = { card: 300, row: 500 } as const;
