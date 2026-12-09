import { needsAttention, totalOf, worstOf, type SeverityCounts } from "@my-project/shared";
import { KeyRound } from "lucide-react";
import type React from "react";
import { OptionalTooltip } from "@/core/components/ui/tooltip";
import { CHIP_TOOLTIP_DELAY_MS, type ChipSize } from "../../shared/chip";
import type { ChipLinkTarget } from "../../shared/chipLink";
import { SeverityCountBadge } from "../../shared/SeverityCountBadge";
import { NO_VALUE } from "../constants";
import { secretsLabel, secretsWords } from "../copy";
import { StatusChip } from "../StateBlocks";

export interface SecretsChipProps {
  /**
   * The exposed secrets by severity, or only their number where the answer has no split; `null`: no exposed-secrets
   * scan, drawn as a dash. No secrets draw nothing.
   */
  secrets: Readonly<SeverityCounts> | number | null;
  /** The list was cut at the read limit: "500+ secrets". */
  truncated?: boolean;
  /** `compact`: the key and the figure, for a row whose column names what it counts. */
  display?: "full" | "compact";
  size?: ChipSize;
  link?: ChipLinkTarget;
  tooltip?: React.ReactNode;
  delayDuration?: number;
  className?: string;
}

/**
 * The exposed secrets of a target, never added to its vulnerabilities: the key, "1 secret" or "2 secrets", tinted or
 * filled by the worst severity of the secrets as a verdict is, and Info-tinted where they have no severity.
 */
export function SecretsChip({
  secrets,
  truncated = false,
  display = "full",
  size,
  link,
  tooltip,
  delayDuration = CHIP_TOOLTIP_DELAY_MS.card,
  className,
}: SecretsChipProps) {
  if (secrets === null) {
    return (
      <StatusChip
        state="noScanData"
        icon={KeyRound}
        label={NO_VALUE}
        name="Exposed secrets: no scan data"
        size={size}
        tooltip={tooltip}
        delayDuration={delayDuration}
        className={className}
      />
    );
  }

  const counts = typeof secrets === "number" ? null : secrets;
  const count = typeof secrets === "number" ? secrets : totalOf(secrets);
  if (count === 0) return null;

  const { plus, noun } = secretsWords(count, truncated);
  const compact = display === "compact";

  return (
    <OptionalTooltip title={tooltip} delayDuration={delayDuration}>
      <SeverityCountBadge
        count={count}
        severity={(counts && worstOf(counts)?.severity) || "Info"}
        icon={KeyRound}
        suffix={compact ? plus : `${plus} ${noun}`}
        tone={counts && needsAttention(counts) ? "solid" : "soft"}
        size={size}
        link={link}
        expanded={compact ? secretsLabel(count, truncated) : undefined}
        ariaLabel={(compact || tooltip) && !link ? `${count}${plus} exposed ${noun}` : undefined}
        tabIndex={tooltip && !link ? 0 : undefined}
        className={className}
      />
    </OptionalTooltip>
  );
}
