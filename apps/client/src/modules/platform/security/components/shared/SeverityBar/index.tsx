import type { SeverityCounts } from "@my-project/shared";
import { cn } from "@/core/utils/classname";
import { formatCount } from "@/core/utils/format/count";
import { StackedProgressBar, type StackedBarForm, type StackedProgressBarProps } from "../StackedProgressBar";
import { severitySegments, type SeveritySegmentsOptions } from "./segments";

export interface SeverityBarProps
  extends Omit<StackedProgressBarProps, "segments" | "total" | "form">, SeveritySegmentsOptions {
  counts: Readonly<SeverityCounts>;
  /** `thin`, the default, and `dense` draw no label and give Critical and High no floor; `tall` labels its blocks. */
  form?: Exclude<StackedBarForm, "default">;
}

/**
 * The split of one scan's active findings by severity, Info last. Static, it is an image named by its counts; with
 * `linkFor`, a labelled group of links. No bar for a total of 0: the caller shows its state chip.
 */
export function SeverityBar({ counts, form = "thin", only, linkFor, ...rest }: SeverityBarProps) {
  const segments = severitySegments(counts, { only, linkFor });
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);

  return <StackedProgressBar segments={segments} total={total} form={form} {...rest} />;
}

export interface BarLegendItem {
  label: string;
  /** The swatch: a fill class, or `VERDICT_SWATCH_CLASS` of a verdict. */
  swatchClassName: string;
  value?: number;
}

/** The legend of a bar: each item's swatch and name in the given order, and its figure with `withValues`. */
export function BarLegend({
  items,
  withValues = false,
  className,
}: {
  items: readonly BarLegendItem[];
  withValues?: boolean;
  className?: string;
}) {
  return (
    <ul className={cn("text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs", className)}>
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span aria-hidden className={cn("box-border size-2 rounded-sm", item.swatchClassName)} />
          {item.label}
          {withValues && item.value !== undefined ? (
            <span className="text-foreground font-semibold tabular-nums">{formatCount(item.value)}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
