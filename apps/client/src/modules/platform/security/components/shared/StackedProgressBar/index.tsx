import { useCallback, useState } from "react";
import type React from "react";
import { OptionalTooltip } from "@/core/components/ui/tooltip";
import { cn } from "@/core/utils/classname";
import { STATUS_COLORS } from "@/modules/platform/security/constants/colors";
import { CHIP_TOOLTIP_DELAY_MS } from "../chip";
import { ChipLinkAnchor } from "../ChipLinkAnchor";
import { CHIP_LINK_CLASS, chipLinkName, type ChipLinkTarget } from "../chipLink";
import { formatCount } from "@/core/utils/format/count";
import { BLOCK_GAP_PX, MIN_BLOCK_PX, barShare, blockLabel, labelFloor, layoutBlocks } from "./layout";

interface SegmentBase {
  value: number;
  label: string;
  /**
   * The color of the label printed on the fill. A tall block prints no label without it; on `default` it replaces the
   * white number with its shadow.
   */
  labelClassName?: string;
  /** The block is the link to what it counts; a decorative bar draws no link. */
  link?: ChipLinkTarget;
  /** A tall labelled bar never draws the block narrower than this, in px: Critical and High get `LABEL_FLOOR_PX`. */
  minWidth?: number;
}

/** A part of the bar: a CSS color (the SCA callers) or a fill class (the severity tokens, `bg-border`). */
export type ProgressSegment = SegmentBase &
  ({ color: string; fillClassName?: never } | { fillClassName: string; color?: never });

export type StackedBarForm = "default" | "thin" | "dense" | "tall";

export interface StackedProgressBarProps {
  segments: ProgressSegment[];
  /** The sum the parts are shares of. 0: the `default` form draws its green 0 bar, the other forms draw nothing. */
  total: number;
  /**
   * `default`: the SCA bar, bordered, each count in white; it takes none of `max`, `caption`, `decorative` and
   * `delayDuration`. `thin` and `dense`: fully rounded, no text. `tall`: a label in each block that has room for it.
   */
  form?: StackedBarForm;
  /**
   * A node: the caller's tooltip. `false`: none. Left out: none on `default`; on the other forms one line of the parts
   * that have a value ("Critical 3 · High 4"), and none when only one part has one.
   */
  tooltip?: React.ReactNode | false;
  /**
   * The largest total of the bars of a list on one scale: each bar takes its share of the width. A bar too narrow for
   * the floors of its blocks clips the last ones; its name and its tooltip keep every count.
   */
  max?: number;
  /** What the bar counts, the start of its accessible name; the name then lists every count. */
  caption?: string;
  /** Inside a link or a card that is one link: hidden from assistive technology, no tab stop, no tooltip, no links. */
  decorative?: boolean;
  /** Pointer delay of the tooltip: `CHIP_TOOLTIP_DELAY_MS.row` in table rows. Focus opens it at once. */
  delayDuration?: number;
  className?: string;
}

const FORM = {
  thin: { height: "h-2", corners: "rounded-full", min: MIN_BLOCK_PX.thin, labelled: false },
  dense: { height: "h-1", corners: "rounded-full", min: MIN_BLOCK_PX.thin, labelled: false },
  tall: { height: "h-7", corners: "rounded-[4px]", min: MIN_BLOCK_PX.tall, labelled: true },
} as const;

/**
 * The layout width of the element the returned ref is set on, followed while it changes; 0 until it is measured. An
 * element that mounts later is measured when it mounts. `offsetWidth`, not the box: a resize observer misses the end of
 * a transform, such as the zoom of an opening dialog.
 */
function useElementWidth() {
  const [width, setWidth] = useState(0);
  const ref = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const measure = () => setWidth(element.offsetWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [ref, width] as const;
}

function defaultTooltip(shown: readonly ProgressSegment[]): React.ReactNode {
  if (shown.length < 2) return undefined;
  return (
    <p className="text-xs">{shown.map((segment) => `${segment.label} ${formatCount(segment.value)}`).join(" · ")}</p>
  );
}

function SegmentedBar({
  segments,
  total,
  form,
  tooltip,
  max,
  caption,
  decorative = false,
  delayDuration = CHIP_TOOLTIP_DELAY_MS.card,
  className,
}: StackedProgressBarProps & { form: Exclude<StackedBarForm, "default"> }) {
  const spec = FORM[form];
  const [measureRef, width] = useElementWidth();
  const shown = segments.filter((segment) => segment.value > 0);
  if (total <= 0 || shown.length === 0) return null;

  const share = barShare(total, max);
  const linked = !decorative && shown.some((segment) => segment.link);
  const floors = shown.map((segment) =>
    spec.labelled && segment.labelClassName && segment.minWidth !== undefined
      ? labelFloor(segment, segment.minWidth)
      : spec.min
  );
  const widths = spec.labelled
    ? layoutBlocks(
        shown.map((segment) => segment.value),
        floors,
        width * share - BLOCK_GAP_PX * (shown.length - 1)
      )
    : [];
  const counts = segments.map((segment) => `${segment.label} ${segment.value}`).join(", ");
  const tip = decorative || tooltip === false ? undefined : tooltip !== undefined ? tooltip : defaultTooltip(shown);

  const bar = (
    <div
      {...(decorative
        ? { "aria-hidden": true }
        : { role: linked ? "group" : "img", "aria-label": caption ? `${caption}: ${counts}` : counts })}
      tabIndex={tip && !linked ? 0 : undefined}
      className={cn(
        "focus-visible:ring-ring flex overflow-hidden focus-visible:ring-2 focus-visible:outline-none",
        spec.height,
        spec.corners
      )}
      style={{ width: `${share * 100}%`, gap: BLOCK_GAP_PX }}
    >
      {shown.map((segment, index) => {
        const text = spec.labelled && segment.labelClassName ? blockLabel(segment, widths[index]) : "";
        const blockClass = cn(
          "box-border flex min-w-0 items-center justify-center overflow-hidden",
          segment.fillClassName,
          spec.labelled
            ? "rounded-[4px] text-xs font-semibold"
            : cn(index === 0 && "rounded-l-full", index === shown.length - 1 && "rounded-r-full")
        );
        const style = {
          flexGrow: segment.value,
          flexBasis: 0,
          minWidth: floors[index],
          backgroundColor: segment.color,
        };
        const content = text ? (
          <span className={cn("whitespace-nowrap tabular-nums", segment.labelClassName)}>{text}</span>
        ) : null;

        const block =
          linked && segment.link ? (
            <ChipLinkAnchor
              link={segment.link}
              name={chipLinkName({
                visible: text,
                expanded: `${segment.label} ${segment.value}`,
                linkLabel: segment.link.linkLabel,
              })}
              className={cn(blockClass, CHIP_LINK_CLASS, "focus-visible:ring-inset")}
              style={style}
            >
              {content}
            </ChipLinkAnchor>
          ) : (
            <span
              className={blockClass}
              style={style}
              {...(linked ? { role: "img", "aria-label": `${segment.label} ${segment.value}` } : {})}
            >
              {content}
            </span>
          );

        // In a linked bar each block carries the tooltip, so that it describes the focused link.
        return (
          <OptionalTooltip key={segment.label} title={linked ? tip : undefined} delayDuration={delayDuration}>
            {block}
          </OptionalTooltip>
        );
      })}
    </div>
  );

  return (
    <div ref={spec.labelled ? measureRef : undefined} className={cn("w-full min-w-0", className)}>
      <OptionalTooltip title={linked ? undefined : tip} delayDuration={delayDuration}>
        {bar}
      </OptionalTooltip>
    </div>
  );
}

/**
 * The SCA bar (`default`) and the security bars (`thin`, `dense`, `tall`): parts in their fixed order with a
 * `BLOCK_GAP_PX` gap on the security forms, a part at 0 drawing nothing.
 */
export function StackedProgressBar(props: StackedProgressBarProps) {
  const { form = "default" } = props;
  return form === "default" ? <DefaultBar {...props} /> : <SegmentedBar {...props} form={form} />;
}

function DefaultBar({ segments, total, tooltip, className = "" }: StackedProgressBarProps) {
  if (total === 0) {
    return (
      <div
        className={`border-border relative h-6 w-full overflow-hidden rounded border ${className}`}
        style={{ backgroundColor: STATUS_COLORS.PASSED }}
      >
        <div className="flex h-full items-center justify-center text-xs font-semibold text-white">0</div>
      </div>
    );
  }

  const progressBarElement = (
    <div className={`border-border bg-muted/20 relative h-6 w-full overflow-hidden rounded border ${className}`}>
      <div className="flex h-full w-full">
        {segments.map((segment, index) => {
          const percentage = total > 0 ? (segment.value / total) * 100 : 0;
          if (segment.value === 0) return null;

          return (
            <div
              key={index}
              style={{
                width: `${percentage}%`,
                backgroundColor: segment.color,
                minWidth: percentage > 0 ? "2px" : "0",
              }}
              className={cn("relative flex h-full items-center justify-center", segment.fillClassName)}
              title={`${segment.label}: ${segment.value}`}
            >
              <span
                className={cn(
                  "text-xs font-semibold",
                  segment.labelClassName ?? "text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]"
                )}
              >
                {segment.value}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <OptionalTooltip title={tooltip} placement="left">
      {progressBarElement}
    </OptionalTooltip>
  );
}
