import {
  CircleCheck,
  CircleDashed,
  CirclePause,
  RefreshCw,
  TriangleAlert,
  Unplug,
  type LucideIcon,
} from "lucide-react";
import type React from "react";
import { EmptyList } from "@/core/components/EmptyList";
import { LearnMoreLink } from "@/core/components/LearnMoreLink";
import { TextWithTooltip } from "@/core/components/TextWithTooltip";
import { Alert } from "@/core/components/ui/alert";
import { Badge } from "@/core/components/ui/badge";
import { Button } from "@/core/components/ui/button";
import { OptionalTooltip } from "@/core/components/ui/tooltip";
import { cn } from "@/core/utils/classname";
import { EDP_OPERATOR_GUIDE } from "@/k8s/constants/docs-urls";
import { CLEAN_BADGE_CLASSES } from "../../../constants/severity";
import { CHIP_SIZE, CHIP_TOOLTIP_DELAY_MS, type ChipSize } from "../../shared/chip";
import { CHIP_LINK_TEXT_CLASS } from "../../shared/chipLink";
import { DEFECTDOJO_STATE_TEXT, NO_VALUE, STATUS_WORDS } from "../constants";
import { formatNoScanSentence } from "../copy";
import { formatScanTime } from "../utils";

/** The portal server has no DefectDojo URL or token. One block for the whole view. */
export function NotConfiguredState() {
  return (
    <div className="flex flex-col items-center gap-2">
      <EmptyList
        customText={DEFECTDOJO_STATE_TEXT.notConfigured}
        description="The portal has no DefectDojo connection. Set the DefectDojo URL in the portal chart values and the token in the portal secret."
        icon={<Unplug className="text-muted-foreground size-16" aria-hidden />}
        linkText=""
      />
      <LearnMoreLink url={EDP_OPERATOR_GUIDE.DEFECT_DOJO.url} />
    </div>
  );
}

interface RetryAlertProps {
  title: string;
  message: string;
  onRetry: () => void;
  /** The retry is running. */
  isRetrying: boolean;
}

function RetryAlert({ title, message, onRetry, isRetrying }: RetryAlertProps) {
  return (
    <Alert variant="destructive" title={title}>
      <div className="flex flex-col items-start gap-2">
        <span>{message}</span>
        <Button variant="outline" size="sm" onClick={onRetry} disabled={isRetrying}>
          <RefreshCw aria-hidden />
          Retry
        </Button>
      </div>
    </Alert>
  );
}

export interface RetryIconButtonProps extends Omit<
  React.ComponentProps<typeof Button>,
  "children" | "disabled" | "aria-label"
> {
  onRetry: () => void;
  isRetrying: boolean;
}

/** Retry in a one-line view; the blocks have a Retry button with its label. Other props reach the button: a tooltip. */
export function RetryIconButton({ onRetry, isRetrying, onClick, ...rest }: RetryIconButtonProps) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      {...rest}
      onClick={(event) => {
        onClick?.(event);
        onRetry();
      }}
      disabled={isRetrying}
      aria-label="Retry"
    >
      <RefreshCw className={cn("size-3.5", isRetrying && "animate-spin")} aria-hidden />
    </Button>
  );
}

/** A dash in a one-line view, with the reason there is no value. */
export function DashLine({ reason }: { reason: string }) {
  return (
    <div className="text-muted-foreground flex min-w-0 items-center gap-1">
      <span className="text-xs" aria-hidden>
        {NO_VALUE}
      </span>
      <TextWithTooltip text={reason} className="min-w-0 text-xs" maxLineAmount={2} />
    </div>
  );
}

export interface FailedLineProps extends Pick<RetryIconButtonProps, "onRetry" | "isRetrying"> {
  reason: string;
  retryClassName?: string;
}

/** A failure in a one-line view, with its Retry. */
export function FailedLine({ reason, onRetry, isRetrying, retryClassName }: FailedLineProps) {
  return (
    <div className="text-destructive flex min-w-0 items-center gap-1">
      <TextWithTooltip text={reason} className="min-w-0 text-xs" maxLineAmount={2} />
      <RetryIconButton onRetry={onRetry} isRetrying={isRetrying} className={retryClassName} />
    </div>
  );
}

export interface UnreachableStateProps {
  onRetry: () => void;
  isRetrying?: boolean;
  /** Names the part that failed. */
  what?: string;
  wholePage?: boolean;
}

/** DefectDojo is down, timed out or rejected the token. Says nothing of the address or the token. */
export function UnreachableState({
  onRetry,
  isRetrying = false,
  what = "Security findings",
  wholePage = false,
}: UnreachableStateProps) {
  return (
    <RetryAlert
      title={DEFECTDOJO_STATE_TEXT.unreachable}
      message={
        wholePage ? `${what} cannot be loaded.` : `${what} cannot be loaded. The rest of the page is not affected.`
      }
      onRetry={onRetry}
      isRetrying={isRetrying}
    />
  );
}

export interface LoadFailedStateProps {
  /** The message of the error. */
  message: string;
  onRetry: () => void;
  isRetrying?: boolean;
}

/** The server could not answer: a failure that is none of the DefectDojo states, such as a denied Kubernetes read. */
export function LoadFailedState({ message, onRetry, isRetrying = false }: LoadFailedStateProps) {
  return (
    <RetryAlert title={DEFECTDOJO_STATE_TEXT.loadFailed} message={message} onRetry={onRetry} isRetrying={isRetrying} />
  );
}

export interface NoScanDataStateProps {
  /** What writes the data to DefectDojo, for example "CI security scan". */
  producer: string;
  /** What has no data, for example "Code findings". */
  what: string;
  subject?: string;
  hint?: string;
  className?: string;
}

/** No scan reached DefectDojo. Names the producer so that the reader knows what to run. */
export function NoScanDataState({ producer, what, subject = "this project", hint, className }: NoScanDataStateProps) {
  return (
    <div className={cn("text-muted-foreground flex items-start gap-2", className)}>
      <CircleDashed className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 text-sm">
        <p className="text-foreground font-medium">{DEFECTDOJO_STATE_TEXT.noScanData}</p>
        <p className="text-xs">{formatNoScanSentence({ producer, findings: what, subject })}</p>
        {hint && <p className="text-xs">{hint}</p>}
      </div>
    </div>
  );
}

export type StatusChipState = keyof typeof STATUS_WORDS;

const QUIET_CHIP = "border-border bg-transparent text-muted-foreground";
const ALERT_CHIP = "border-foreground/50 bg-transparent text-foreground";

/** Each state an icon and a word, never color alone; a source error never wears a severity hue. */
const STATUS_CHIP: Record<StatusChipState, { icon: LucideIcon; className: string }> = {
  clean: { icon: CircleCheck, className: cn(CLEAN_BADGE_CLASSES.combined, CLEAN_BADGE_CLASSES.border) },
  noScanData: {
    icon: CircleDashed,
    className: "border-dashed border-muted-foreground/60 bg-transparent text-muted-foreground",
  },
  notRunning: { icon: CirclePause, className: QUIET_CHIP },
  notConfigured: { icon: Unplug, className: QUIET_CHIP },
  unreachable: { icon: TriangleAlert, className: ALERT_CHIP },
  loadFailed: { icon: TriangleAlert, className: ALERT_CHIP },
};

export interface StatusChipProps {
  state: StatusChipState;
  label?: string;
  /** In place of the icon of the state: `KeyRound` for a missing exposed-secrets scan. */
  icon?: LucideIcon;
  /** Without it: the size of a chip in a table. */
  size?: ChipSize;
  /** The accessible name, where the word alone does not say what it is about: "{caption}: No scan data". */
  name?: string;
  tooltip?: React.ReactNode;
  delayDuration?: number;
  className?: string;
}

/** A state with no figure. It never links: only Clean has something to open, through the status element's link. */
export function StatusChip({
  state,
  label = STATUS_WORDS[state],
  icon,
  size,
  name,
  tooltip,
  delayDuration = CHIP_TOOLTIP_DELAY_MS.card,
  className,
}: StatusChipProps) {
  const Icon = icon ?? STATUS_CHIP[state].icon;
  const chip = (
    <Badge
      variant="outline"
      className={cn(
        size && cn("rounded-full", CHIP_SIZE[size]),
        STATUS_CHIP[state].className,
        CHIP_LINK_TEXT_CLASS,
        className
      )}
      tabIndex={tooltip ? 0 : undefined}
      {...(name || tooltip ? { role: "img", "aria-label": name ?? label } : {})}
    >
      <Icon aria-hidden />
      {label}
    </Badge>
  );

  return (
    <OptionalTooltip title={tooltip} delayDuration={delayDuration}>
      {chip}
    </OptionalTooltip>
  );
}

/** A scan that ran and reported no active finding. Never used for "no scan data". */
export function NoFindingsBadge({
  label = DEFECTDOJO_STATE_TEXT.noFindings,
  className,
}: {
  label?: string;
  className?: string;
}) {
  return <StatusChip state="clean" label={label} className={className} />;
}

export function CleanLevelState({ lastUpload }: { lastUpload: string | null }) {
  return (
    <>
      <NoFindingsBadge />
      <span className="text-muted-foreground">Last upload {formatScanTime(lastUpload)}</span>
    </>
  );
}
