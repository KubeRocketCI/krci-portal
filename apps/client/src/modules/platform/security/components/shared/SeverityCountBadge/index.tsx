import type { LucideIcon } from "lucide-react";
import type React from "react";
import { BadgeRoot } from "@/core/components/ui/badge";
import { cn } from "@/core/utils/classname";
import { getSeverityBadgeClasses, getSeverityFillClasses } from "../../../constants/severity";
import { CHIP_SIZE, type ChipSize, type ChipTone } from "../chip";
import { ChipLinkAnchor } from "../ChipLinkAnchor";
import { CHIP_LINK_CLASS, CHIP_LINK_TEXT_CLASS, chipLinkName, type ChipLinkTarget } from "../chipLink";

function toneClass(severity: string, tone: ChipTone | undefined): string {
  if (tone === "solid") {
    const { fill, onFill } = getSeverityFillClasses(severity);
    return cn("border border-transparent", fill, onFill);
  }
  const classes = getSeverityBadgeClasses(severity);
  return tone === "soft" ? cn("border", classes.combined, classes.border) : classes.combined;
}

export interface SeverityCountBadgeProps extends Omit<React.ComponentProps<"span">, "children"> {
  /**
   * Count to display. `null`: there is no count, shown as a dash and never as 0.
   */
  count: number | null;
  /**
   * Severity level (critical, high, medium, low, unknown)
   * Case-insensitive
   */
  severity: string;
  /**
   * Whether to show 0 as a badge or as plain text
   * @default false (shows "0" as muted text when count is 0)
   */
  showZeroAsBadge?: boolean;
  /**
   * Accessible name of the count, for places where the severity is not named by a column header.
   * Without it the badge adds no name of its own. A link is named by its text and its target instead.
   */
  ariaLabel?: string;
  /** Printed in the chip before the count: the severity word of a verdict, "Critical 3". */
  label?: string;
  /** Before the label, decorative: `ShieldAlert` of a verdict, `KeyRound` of exposed secrets. */
  icon?: LucideIcon;
  /** Right after the count: "+" where a list was cut, " secrets". */
  suffix?: string;
  /** Without it: the tinted pill of a count in a table, with no hairline. */
  tone?: ChipTone;
  /** Without it: the size of a count in a table. */
  size?: ChipSize;
  /** The chip is the link to what it counts: one tab stop, named by its text and the target's `linkLabel`. */
  link?: ChipLinkTarget;
  /** The chip in full words where it prints less ("1" of "1 secret"): the second part of the link's name. */
  expanded?: string;
}

/**
 * Severity count badge for displaying vulnerability counts in tables, and the count and verdict chips of the security
 * views.
 *
 * Shows count value with severity-appropriate coloring.
 * When count is 0, shows muted "0" text (or badge if showZeroAsBadge is true). When count is null, shows a muted dash.
 * Figures are plain digits ("1284"); a tooltip groups them. A zero and a dash are never links.
 *
 * @example
 * // In a table column
 * <SeverityCountBadge count={42} severity="critical" />
 *
 * // Shows "0" as muted text
 * <SeverityCountBadge count={0} severity="high" />
 *
 * // The verdict of one target
 * <SeverityCountBadge count={3} severity="Critical" label="Critical" icon={ShieldAlert} tone="solid" size="sm" />
 */
export function SeverityCountBadge({
  count,
  severity,
  showZeroAsBadge = false,
  ariaLabel,
  label,
  icon: Icon,
  suffix,
  tone,
  size,
  link,
  expanded,
  className,
  ...rest
}: SeverityCountBadgeProps) {
  const name = ariaLabel ? ({ role: "img", "aria-label": ariaLabel } as const) : {};

  if (count === null || (count === 0 && !showZeroAsBadge)) {
    return (
      <span
        {...rest}
        {...name}
        className={cn(
          "text-muted-foreground shrink-0 text-sm whitespace-nowrap",
          Icon && "inline-flex items-center gap-1",
          className
        )}
      >
        {Icon ? <Icon className="size-3 shrink-0" aria-hidden /> : null}
        {count === null ? "—" : 0}
      </span>
    );
  }

  const target = count > 0 ? link : undefined;
  const text = `${count}${suffix ?? ""}`;
  const chipClass = cn(
    "min-w-[2rem] rounded-full",
    size && CHIP_SIZE[size],
    toneClass(severity, tone),
    CHIP_LINK_TEXT_CLASS,
    target && CHIP_LINK_CLASS,
    className
  );
  const content = (
    <>
      {Icon ? <Icon aria-hidden /> : null}
      {label ? `${label} ` : null}
      {text}
    </>
  );

  if (target) {
    const visible = label ? `${label} ${text}` : text;
    return (
      <BadgeRoot asChild variant={null} className={chipClass}>
        <ChipLinkAnchor {...rest} link={target} name={chipLinkName({ visible, expanded, linkLabel: target.linkLabel })}>
          {content}
        </ChipLinkAnchor>
      </BadgeRoot>
    );
  }

  return (
    <BadgeRoot variant={null} {...rest} {...name} className={chipClass}>
      {content}
    </BadgeRoot>
  );
}
