import { Fragment, useState, type ComponentType, type MouseEvent } from "react";
import type { PipelineEnvironmentsInput, Stage } from "@my-project/shared";
import { Skeleton } from "@/core/components/ui/skeleton";
import { cn } from "@/core/utils/classname";
import { REVEAL_SCROLL_MARGIN_CLASS } from "@/core/utils/reveal";
import { EnvironmentSecurity, EnvironmentSecuritySkeleton } from "../EnvironmentSecurity";
import { HorizontalFlowConnector } from "../HorizontalFlowConnector";
import { PipelineEnvironmentCard, type PipelineEnvironmentCardProps } from "../PipelineEnvironmentCard";
import { SECURITY_SLOT_CLASS } from "../PipelineEnvironmentCard/constants";
import { EdgeCueButton } from "./components/EdgeCueButton";
import { OutageLine } from "./components/OutageLine";
import type { EdgeCue } from "./edgeCues";
import { revealCueTarget, useEdgeCues } from "./hooks/useEdgeCues";
import { useEnvironmentsSecurity } from "./hooks/useEnvironmentsSecurity";

const SKELETON_CARD_COUNT = 4;

/**
 * A slot is as wide as its card, 208 to 320 px, and does not grow with the row, so that a few Environments stay compact
 * cards and the free width stays at the row's right end. Only the figures line of the security block widens a card past
 * 208 px, until C, H and the key chip fit on one line; past 320 px the key chip wraps. The rest of the card adds no width
 * (`NO_INTRINSIC_WIDTH_CLASS`). A slot never shrinks, so the row scrolls sideways when the cards do not fit.
 */
const CARD_SLOT_CLASS = "flex w-max min-w-52 max-w-xs shrink-0 items-stretch rounded-2xl";

function EnvironmentCardSkeleton() {
  return (
    <div
      className="border-border bg-card relative flex h-auto min-w-0 flex-1 flex-col items-start rounded-2xl border-2 p-4"
      aria-hidden
    >
      <div className="absolute top-5 right-5">
        <Skeleton className="size-2.5 rounded-full" />
      </div>
      <div className="flex items-center gap-2">
        <Skeleton className="size-8 rounded-xl" />
        <Skeleton className="h-4 w-24" />
      </div>
      <div className="mt-2 space-y-1">
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-[85%]" />
      </div>
      <div className="border-border mt-3 flex w-full border-t pt-3">
        <Skeleton className="h-3 w-28" />
      </div>
      <div className={SECURITY_SLOT_CLASS}>
        <EnvironmentSecuritySkeleton />
      </div>
    </div>
  );
}

function FlowConnectorSkeleton({ isFirst = false }: { isFirst?: boolean }) {
  return (
    <div className="flex flex-shrink-0 items-center px-2">
      <div className="flex items-center gap-1">
        {!isFirst && <Skeleton className="h-px w-6" />}
        <Skeleton className="h-6 w-14 rounded-full" />
        <Skeleton className="h-px w-2" />
        <Skeleton className="size-4 rounded" />
      </div>
    </div>
  );
}

interface HorizontalEnvironmentFlowProps {
  stages: readonly Stage[];
  selectedEnvironment: string | null;
  /** The Deployment, whose one answer holds the security of every Environment of the row. */
  input: PipelineEnvironmentsInput;
  /** The cluster of the Environment pages the blocks open. */
  clusterName: string;
  isLoading?: boolean;
  /** The card around the security block: the live card on the page, a card of fixed data in a story. */
  Card?: ComponentType<PipelineEnvironmentCardProps>;
}

/**
 * The row of Environment cards, each with its security block. A state of the whole answer shows once above the row.
 * While an Environment that is not fully in view holds a Critical or High vulnerability, a cue at that edge of the
 * row says so and brings it into view.
 */
export function HorizontalEnvironmentFlow({
  stages,
  selectedEnvironment,
  input,
  clusterName,
  isLoading = false,
  Card = PipelineEnvironmentCard,
}: HorizontalEnvironmentFlowProps) {
  const { security, onRetry, isRetrying } = useEnvironmentsSecurity(input);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const cues = useEdgeCues(scroller, security.attention);

  if (isLoading) {
    return (
      <div className="overflow-x-auto pb-2" data-tour="deployment-env-flow">
        <div className="flex items-stretch gap-0">
          {Array.from({ length: SKELETON_CARD_COUNT }).map((_, index) => (
            <Fragment key={`skeleton-${index}`}>
              <FlowConnectorSkeleton isFirst={index === 0} />
              <div className={CARD_SLOT_CLASS}>
                <EnvironmentCardSkeleton />
              </div>
            </Fragment>
          ))}
        </div>
      </div>
    );
  }

  if (stages.length === 0) {
    return null;
  }

  const reveal = (cue: EdgeCue, event: MouseEvent<HTMLButtonElement>) => {
    if (scroller) revealCueTarget(scroller, cue, event);
  };

  const securityOf = (stage: string) =>
    security.outage ? null : (
      <EnvironmentSecurity
        status={security.statusOf(stage)}
        params={{ ...input, clusterName, stage }}
        scaleMax={security.scaleMax}
      />
    );

  return (
    <div>
      {security.outage ? <OutageLine status={security.outage} onRetry={onRetry} isRetrying={isRetrying} /> : null}
      {/* The padding gives the ring of a revealed card room inside the scroller, which clips; the negative margin
          takes it back. The scroller is the flex row itself, so its end padding is part of its scroll range. The end
          takes 2 px more: the scroll range is snapped to whole pixels, and 4 px left the 4 px ring 0.14 px short.
          `isolate` keeps the z-index of the cues inside the row, under the fixed page header. */}
      <div className="relative isolate -ms-1 -me-1.5 -mt-1">
        {cues.left ? <EdgeCueButton cue={cues.left} onReveal={reveal} /> : null}
        <div
          ref={setScroller}
          className="flex items-stretch overflow-x-auto ps-1 pe-1.5 pt-1 pb-2"
          data-tour="deployment-env-flow"
        >
          {stages.map((stage, index) => (
            <Fragment key={stage.metadata.name}>
              <HorizontalFlowConnector triggerType={stage.spec.triggerType} isFirst={index === 0} />
              <div data-environment={stage.spec.name} className={cn(CARD_SLOT_CLASS, REVEAL_SCROLL_MARGIN_CLASS)}>
                <Card
                  stage={stage}
                  isSelected={stage.spec.name === selectedEnvironment}
                  security={securityOf(stage.spec.name)}
                />
              </div>
            </Fragment>
          ))}
        </div>
        {cues.right ? <EdgeCueButton cue={cues.right} onReveal={reveal} /> : null}
      </div>
    </div>
  );
}
