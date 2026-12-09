import { needsAttention, worstOf } from "@my-project/shared";
import { KeyRound, ShieldAlert } from "lucide-react";
import { OptionalTooltip, Tooltip } from "@/core/components/ui/tooltip";
import { cn } from "@/core/utils/classname";
import { CHIP_SIZE, CHIP_TOOLTIP_DELAY_MS, type ChipSize } from "../../shared/chip";
import { CHIP_LINK_CLASS, CHIP_LINK_TEXT_CLASS, chipLinkName, type ChipLinkTarget } from "../../shared/chipLink";
import { ChipLinkAnchor } from "../../shared/ChipLinkAnchor";
import { SeverityCountBadge } from "../../shared/SeverityCountBadge";
import { STATUS_WORDS } from "../constants";
import { SecretsChip } from "../SecretsChip";
import { RetryIconButton, StatusChip } from "../StateBlocks";
import { uploadDate } from "../utils";
import { normalizeStatus, secretsCount, statusTooltipLines, statusVisibleText } from "./statusCopy";
import type { SecurityStatusValue, StatusTooltipOptions, TipLine } from "./types";

const LINE_ICON = { vulnerabilities: ShieldAlert, secrets: KeyRound } as const;

/**
 * The body of a security tooltip: the lines of `statusTooltipLines` in the tooltip's own color, each counts line with
 * the icon of its kind. For a surface that wraps its own link and tooltip around a verdict.
 */
export function StatusTooltipContent({ lines }: { lines: readonly TipLine[] }) {
  return (
    <div className="space-y-0.5 text-xs">
      {lines.map((line, index) => {
        const Icon = line.kind === "plain" ? null : LINE_ICON[line.kind];
        return (
          <p key={`${index}:${line.text}`} className="flex items-start gap-1.5">
            {Icon ? <Icon className="mt-px size-3 shrink-0" aria-hidden /> : null}
            <span>{line.text}</span>
          </p>
        );
      })}
    </div>
  );
}

export interface SecurityStatusProps extends Pick<
  StatusTooltipOptions,
  "level" | "subject" | "extraLines" | "whereByKind"
> {
  value: SecurityStatusValue;
  /** What the verdict covers, "Runtime · all containers of this Environment": the start of the name, never printed. */
  caption?: string;
  size?: ChipSize;
  /** Print the date beside Clean ("· Dec 1, 2026"); the tooltip then leaves it out. */
  showDate?: boolean;
  /**
   * The data and Clean chips are one link to what they count: one tab stop and one name. The other states never link;
   * inside a surface's own link use an inert `StatusChip` with `statusTooltipLines`, never this element.
   */
  link?: ChipLinkTarget;
  /** Retry of Unreachable and Failed to load, a button of its own beside the chip. */
  onRetry?: () => void;
  isRetrying?: boolean;
  /** `false` where the page prints what the tooltip would say: no tooltip and no tab stop. */
  tooltip?: false;
  /** Pointer delay of the tooltip: `CHIP_TOOLTIP_DELAY_MS.row` in table rows. Focus opens it at once. */
  delayDuration?: number;
  className?: string;
}

/**
 * The verdict of one target: the worst severity and its count, the exposed secrets apart, Clean, or the word of a
 * state, each with an icon. The tooltip holds what the chips do not print (`statusTooltipLines`).
 */
export function SecurityStatus({
  value: given,
  caption,
  level,
  subject,
  size = "sm",
  showDate = false,
  extraLines,
  whereByKind,
  link,
  onRetry,
  isRetrying = false,
  tooltip,
  delayDuration = CHIP_TOOLTIP_DELAY_MS.card,
  className,
}: SecurityStatusProps) {
  const value = normalizeStatus(given);

  if (value.state === "loading") {
    return (
      <span
        role="status"
        aria-label="Loading security status"
        className={cn("bg-muted inline-flex w-24 shrink-0 animate-pulse rounded-full", CHIP_SIZE[size], className)}
      />
    );
  }

  const tipFor = (printsDate: boolean) => {
    if (tooltip === false) return undefined;
    const lines = statusTooltipLines(value, { level, subject, showDate: printsDate, extraLines, whereByKind });
    return lines.length > 0 ? <StatusTooltipContent lines={lines} /> : undefined;
  };

  if (value.state !== "data" && value.state !== "clean") {
    const retryable = value.state === "unreachable" || value.state === "loadFailed";
    return (
      <span className={cn("inline-flex items-center gap-1", className)}>
        <StatusChip
          state={value.state}
          size={size}
          name={chipLinkName({ caption, visible: STATUS_WORDS[value.state] })}
          tooltip={tipFor(false)}
          delayDuration={delayDuration}
        />
        {retryable && onRetry ? (
          <Tooltip title="Retry" delayDuration={delayDuration}>
            <RetryIconButton onRetry={onRetry} isRetrying={isRetrying} className="[&_svg]:size-3" />
          </Tooltip>
        ) : null}
      </span>
    );
  }

  const data = value.state === "data" ? value : null;
  const counts = data?.counts ?? null;
  const worst = counts ? worstOf(counts) : null;
  const secrets = data && secretsCount(data) > 0 ? (data.secrets ?? data.secretsTotal) : undefined;
  const date = showDate && value.state === "clean" ? uploadDate(value.lastUpload) : null;
  const tip = tipFor(date !== null);

  // The spaces are not drawn between flex items, but they keep the words of the text apart, as in the name.
  const chips = (
    <>
      {worst && counts ? (
        <SeverityCountBadge
          count={worst.count}
          severity={worst.severity}
          label={worst.severity}
          icon={ShieldAlert}
          tone={needsAttention(counts) ? "solid" : "soft"}
          size={size}
        />
      ) : null}
      {value.state === "clean" ? <StatusChip state="clean" size={size} /> : null}{" "}
      {secrets !== undefined ? <SecretsChip secrets={secrets} truncated={data?.secretsTruncated} size={size} /> : null}{" "}
      {date ? <span className={cn("text-muted-foreground text-xs", CHIP_LINK_TEXT_CLASS)}>· {date}</span> : null}
    </>
  );
  const visible = statusVisibleText(value, date);
  const wrapperClass = cn("inline-flex items-center gap-1.5", className);

  const element = link ? (
    <ChipLinkAnchor
      link={link}
      name={chipLinkName({ caption, visible, linkLabel: link.linkLabel })}
      className={cn(wrapperClass, "rounded-full", CHIP_LINK_CLASS)}
    >
      {chips}
    </ChipLinkAnchor>
  ) : (
    <span
      role="img"
      aria-label={chipLinkName({ caption, visible })}
      tabIndex={tip ? 0 : undefined}
      className={wrapperClass}
    >
      {chips}
    </span>
  );

  return (
    <OptionalTooltip title={tip} delayDuration={delayDuration}>
      {element}
    </OptionalTooltip>
  );
}
