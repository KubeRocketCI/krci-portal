import type { MouseEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { BadgeRoot } from "@/core/components/ui/badge";
import { Button } from "@/core/components/ui/button";
import { Tooltip } from "@/core/components/ui/tooltip";
import { cn } from "@/core/utils/classname";
import { StatusTooltipContent } from "@/modules/platform/security/components/defectdojo/SecurityStatus";
import {
  CHIP_SIZE,
  CHIP_TOOLTIP_DELAY_MS,
  severityToneClass,
} from "@/modules/platform/security/components/shared/chip";
import { cueSentence, type EdgeCue } from "../../edgeCues";

export interface EdgeCueButtonProps {
  cue: EdgeCue;
  onReveal: (cue: EdgeCue, event: MouseEvent<HTMLButtonElement>) => void;
}

/**
 * The cue at one edge of the row: a button over the cards. Its chip is the worst level out of view on that side, a word
 * with no figure: a figure on a severity chip counts findings, not Environments. The name and the tooltip carry the
 * Environment counts.
 */
export function EdgeCueButton({ cue, onReveal }: EdgeCueButtonProps) {
  const right = cue.side === "right";
  const Chevron = right ? ChevronRight : ChevronLeft;
  const chevron = <Chevron className="text-muted-foreground size-4" aria-hidden />;
  const sentence = cueSentence(cue);

  return (
    <div className={cn("pointer-events-none absolute inset-y-0 z-20 flex items-center", right ? "right-1" : "left-1")}>
      <Tooltip
        title={
          <StatusTooltipContent
            lines={[
              { kind: "plain", text: sentence },
              { kind: "plain", text: `Scroll to ${cue.target}` },
            ]}
          />
        }
        delayDuration={CHIP_TOOLTIP_DELAY_MS.card}
      >
        <Button
          type="button"
          variant="outline"
          size="xs"
          aria-label={sentence}
          className="pointer-events-auto h-7 gap-0.5 rounded-full px-1.5 shadow-sm"
          onClick={(event) => onReveal(cue, event)}
        >
          {right ? null : chevron}
          <BadgeRoot
            variant={null}
            className={cn(CHIP_SIZE.sm, "rounded-full", severityToneClass(cue.severity, "soft"))}
          >
            {cue.severity}
          </BadgeRoot>
          {right ? chevron : null}
        </Button>
      </Tooltip>
    </div>
  );
}
