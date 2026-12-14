import { useMemo, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Layers, Shield } from "lucide-react";
import { Stage, applicationHealthStatus, getApplicationStatus } from "@my-project/shared";
import { buttonVariants } from "@/core/components/ui/button";
import { ABOVE_STRETCHED_LINK } from "@/core/constants/stretched-link";
import { cn } from "@/core/utils/classname";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { PATH_CDPIPELINE_STAGE_DETAILS_FULL } from "@/modules/platform/cdpipelines/pages/stage-details/route";
import { useStageArgoApplicationListWatch } from "../../hooks/data";
import { usePipelineAppCodebases, useArgoAppsByAppName } from "../../hooks/usePipelineData";
import { routeCDPipelineDetails, type Search } from "../../route";
import { NO_INTRINSIC_WIDTH_CLASS, SECURITY_SLOT_CLASS, selectEnvironmentLabel } from "./constants";

export interface PipelineEnvironmentCardProps {
  stage: Stage;
  isSelected: boolean;
  /** Under the quality gates: the security block of the Environment, which the row draws from its one answer. */
  security?: ReactNode;
}

export interface PipelineEnvironmentCardViewProps extends PipelineEnvironmentCardProps {
  /** The Deployment page, which the card's own link keeps open with this Environment selected. */
  page: { params: { clusterName: string; namespace: string; name: string }; search: Search };
  /** The dot in the corner: the Argo CD health of the Environment's Applications. */
  healthColor: string;
}

/** An Environment card of the Deployment page. It fills its slot of the row, whose width rule is `CARD_SLOT_CLASS`. */
export function PipelineEnvironmentCardView({
  stage,
  isSelected,
  security,
  page,
  healthColor,
}: PipelineEnvironmentCardViewProps) {
  const qualityGates = stage.spec.qualityGates || [];

  return (
    <div
      className={cn(
        buttonVariants({ variant: "ghost" }),
        "pointer-events-none relative flex h-auto min-w-0 flex-1 flex-col items-start justify-start rounded-2xl border-2 p-4",
        isSelected
          ? "border-primary bg-primary/5 shadow-lg"
          : "border-border bg-card hover:border-border/80 hover:bg-card hover:shadow-md"
      )}
    >
      <Link
        to={routeCDPipelineDetails.fullPath}
        params={page.params}
        search={{ ...page.search, environment: stage.spec.name }}
        aria-label={selectEnvironmentLabel(stage.spec.name)}
        aria-current={isSelected ? "true" : undefined}
        className="focus-visible:ring-ring/50 pointer-events-auto absolute inset-0 rounded-2xl outline-none focus-visible:ring-[3px]"
      />

      <div className="absolute top-5 right-5 size-2.5 rounded-full" style={{ backgroundColor: healthColor }} />

      {/* The end padding keeps a cut name clear of the health dot. */}
      <div className={cn("flex items-center gap-2 pe-4", NO_INTRINSIC_WIDTH_CLASS)}>
        <div
          className={cn(
            "mb-3 flex size-8 shrink-0 items-center justify-center rounded-xl",
            isSelected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
          )}
        >
          <Layers className="size-4" />
        </div>

        <Link
          to={PATH_CDPIPELINE_STAGE_DETAILS_FULL}
          params={{
            clusterName: page.params.clusterName,
            cdPipeline: page.params.name,
            namespace: page.params.namespace,
            stage: stage.spec.name,
          }}
          className={cn(ABOVE_STRETCHED_LINK, "text-foreground mb-1 truncate text-sm font-semibold hover:underline")}
        >
          {stage.spec.name}
        </Link>
      </div>
      <div
        className={cn(
          "text-muted-foreground mt-0.5 mb-3 line-clamp-2 text-start text-xs wrap-anywhere whitespace-normal",
          NO_INTRINSIC_WIDTH_CLASS
        )}
      >
        {stage.spec.description || "No description"}
      </div>

      <div
        className={cn(
          "text-muted-foreground border-border mt-3 flex items-center justify-between border-t pt-3 text-xs",
          NO_INTRINSIC_WIDTH_CLASS
        )}
      >
        <span className="flex items-center gap-1">
          <Shield className="size-3" /> {qualityGates.length} quality gates
        </span>
      </div>

      {security ? <div className={SECURITY_SLOT_CLASS}>{security}</div> : null}
    </div>
  );
}

export function PipelineEnvironmentCard({ stage, isSelected, security }: PipelineEnvironmentCardProps) {
  const params = routeCDPipelineDetails.useParams();
  const search = routeCDPipelineDetails.useSearch();

  const stageArgoAppsWatch = useStageArgoApplicationListWatch(stage.spec.name);
  const { data: pipelineAppCodebases } = usePipelineAppCodebases();
  const argoAppsByAppName = useArgoAppsByAppName(stageArgoAppsWatch.data.array);

  const overallHealth = useMemo(() => {
    const statuses: string[] = [];
    for (const appCodebase of pipelineAppCodebases) {
      const argoApp = argoAppsByAppName.get(appCodebase.metadata.name);
      if (!argoApp) {
        statuses.push(applicationHealthStatus.missing);
        continue;
      }
      const healthStatus = getApplicationStatus(argoApp);
      statuses.push(healthStatus.status?.toLowerCase() || applicationHealthStatus.missing);
    }

    if (statuses.length === 0) return "unknown";
    if (statuses.includes(applicationHealthStatus.degraded)) return "degraded";
    if (statuses.includes(applicationHealthStatus.progressing)) return "progressing";
    if (statuses.every((s) => s === applicationHealthStatus.healthy)) return "healthy";
    return "unknown";
  }, [pipelineAppCodebases, argoAppsByAppName]);

  const healthDotColor = {
    healthy: STATUS_COLOR.SUCCESS,
    degraded: STATUS_COLOR.ERROR,
    progressing: STATUS_COLOR.IN_PROGRESS,
    unknown: STATUS_COLOR.UNKNOWN,
  }[overallHealth];

  return (
    <PipelineEnvironmentCardView
      stage={stage}
      isSelected={isSelected}
      security={security}
      page={{ params, search }}
      healthColor={healthDotColor}
    />
  );
}
