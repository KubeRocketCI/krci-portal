import { ATTENTION_SEVERITIES } from "@my-project/shared";
import { Link } from "@tanstack/react-router";
import { Skeleton } from "@/core/components/ui/skeleton";
import { OptionalTooltip } from "@/core/components/ui/tooltip";
import { ABOVE_STRETCHED_LINK } from "@/core/constants/stretched-link";
import { cn } from "@/core/utils/classname";
import { PATH_CDPIPELINE_STAGE_DETAILS_FULL } from "@/modules/platform/cdpipelines/pages/stage-details/route";
import { SecurityStatus } from "@/modules/platform/security/components/defectdojo/SecurityStatus";
import { linesTooltip } from "@/modules/platform/security/components/defectdojo/SecurityStatus/linesTooltip";
import { statusTooltipLines } from "@/modules/platform/security/components/defectdojo/SecurityStatus/statusCopy";
import { LOADING_STATUS_LABEL } from "@/modules/platform/security/components/defectdojo/constants";
import { ENVIRONMENT_CAPTION, ENVIRONMENT_SUBJECT } from "@/modules/platform/security/components/defectdojo/copy";
import { SeverityCountsRow } from "@/modules/platform/security/components/defectdojo/SeverityCountsRow";
import { CHIP_TOOLTIP_DELAY_MS } from "@/modules/platform/security/components/shared/chip";
import { ChipLinkAnchor } from "@/modules/platform/security/components/shared/ChipLinkAnchor";
import {
  CHIP_LINK_CLASS,
  PLAIN_CHIP_LINKS_CLASS,
  type ChipLinkTarget,
} from "@/modules/platform/security/components/shared/chipLink";
import { SeverityBar } from "@/modules/platform/security/components/shared/SeverityBar";
import { NO_INTRINSIC_WIDTH_CLASS } from "../PipelineEnvironmentCard/constants";
import { ExposedSecretsFigure } from "./components/ExposedSecretsFigure";
import { blockName, blockOf, type EnvironmentStatus, type FiguresBlock } from "./model";

interface EnvironmentSecurityProps {
  /** `loading` while the answer is pending. */
  status: EnvironmentStatus | { state: "loading" };
  /** The route parameters of the Environment page, which the block opens. */
  params: { clusterName: string; namespace: string; cdPipeline: string; stage: string };
  /** The one scale of the bars of the row. */
  scaleMax: number;
}

function Figures({ block, scaleMax }: { block: FiguresBlock; scaleMax: number }) {
  return (
    <div className="flex w-full min-w-0 flex-col gap-1.5">
      {block.bar ? <SeverityBar counts={block.bar} max={scaleMax} decorative /> : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <SeverityCountsRow
          counts={block.counts}
          label={ENVIRONMENT_CAPTION}
          only={ATTENTION_SEVERITIES}
          labelStyle="initial"
          activeOnly={false}
          className="contents"
        />
        <ExposedSecretsFigure figure={block.secrets} />
      </div>
    </div>
  );
}

/** One bar and one figure line of the size of the data block. */
export function EnvironmentSecuritySkeleton() {
  return (
    <div role="status" aria-label={LOADING_STATUS_LABEL} className="flex w-full flex-col gap-1.5">
      <Skeleton className="h-2 w-full rounded-full" />
      <Skeleton className="h-5 w-24 rounded-full" />
    </div>
  );
}

/**
 * The runtime findings of an Environment on its card: one link to the Overview tab of its Environment page, above the
 * card's own link. Inside it the bar, the figures and a state chip are one hidden piece: the link's name says them.
 */
export function EnvironmentSecurity({ status, params, scaleMax }: EnvironmentSecurityProps) {
  if (status.state === "loading") {
    return <EnvironmentSecuritySkeleton />;
  }

  const block = blockOf(status);
  const link: ChipLinkTarget = {
    render: (anchor) => (
      <Link to={PATH_CDPIPELINE_STAGE_DETAILS_FULL} params={params} search={{ tab: "overview" }} {...anchor} />
    ),
  };
  const isState = block.kind === "state";
  // A state prints its date beside its chip; the figures leave the date to the tooltip.
  const tooltip = linesTooltip(
    statusTooltipLines(status, { level: "runtime", subject: ENVIRONMENT_SUBJECT, showDate: isState })
  );

  // A state adds no width to the card: the date beside its chip follows the reader's locale. The wrapper is rendered
  // for figures too, so that the link is not remounted when a refetch turns figures into a state.
  return (
    <div className={cn(isState && NO_INTRINSIC_WIDTH_CLASS)}>
      <OptionalTooltip title={tooltip} delayDuration={CHIP_TOOLTIP_DELAY_MS.card}>
        <ChipLinkAnchor
          link={link}
          name={blockName(block, params.stage)}
          className={cn(
            ABOVE_STRETCHED_LINK,
            CHIP_LINK_CLASS,
            PLAIN_CHIP_LINKS_CLASS,
            "block max-w-full rounded-sm",
            isState ? "w-fit" : "w-full"
          )}
        >
          <div aria-hidden>
            {block.kind === "figures" ? (
              <Figures block={block} scaleMax={scaleMax} />
            ) : (
              <SecurityStatus
                value={block.status}
                level="runtime"
                subject={ENVIRONMENT_SUBJECT}
                size="sm"
                showDate
                tooltip={false}
              />
            )}
          </div>
        </ChipLinkAnchor>
      </OptionalTooltip>
    </div>
  );
}
