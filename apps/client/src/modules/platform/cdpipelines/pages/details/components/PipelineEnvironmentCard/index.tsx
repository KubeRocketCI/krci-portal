import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { Layers, Shield } from "lucide-react";
import { Stage, applicationHealthStatus, getApplicationStatus } from "@my-project/shared";
import { buttonVariants } from "@/core/components/ui/button";
import { ABOVE_STRETCHED_LINK } from "@/core/constants/stretched-link";
import { cn } from "@/core/utils/classname";
import { STATUS_COLOR } from "@/k8s/constants/colors";
import { useClusterStore } from "@/k8s/store";
import { useShallow } from "zustand/react/shallow";
import { PATH_CDPIPELINE_STAGE_DETAILS_FULL } from "@/modules/platform/cdpipelines/pages/stage-details/route";
import { useStageArgoApplicationListWatch } from "../../hooks/data";
import { usePipelineAppCodebases, useArgoAppsByAppName } from "../../hooks/usePipelineData";
import { routeCDPipelineDetails } from "../../route";
import { EnvironmentSecurity } from "./components/EnvironmentSecurity";

interface PipelineEnvironmentCardProps {
  stage: Stage;
  isSelected: boolean;
}

export function PipelineEnvironmentCard({ stage, isSelected }: PipelineEnvironmentCardProps) {
  const clusterName = useClusterStore(useShallow((state) => state.clusterName));
  const params = routeCDPipelineDetails.useParams();
  const search = routeCDPipelineDetails.useSearch();

  // Fetch data needed for health calculation
  const stageArgoAppsWatch = useStageArgoApplicationListWatch(stage.spec.name);
  const { data: pipelineAppCodebases } = usePipelineAppCodebases();
  const argoAppsByAppName = useArgoAppsByAppName(stageArgoAppsWatch.data.array);

  const linkParams = {
    clusterName,
    cdPipeline: params.name,
    namespace: params.namespace,
    stage: stage.spec.name,
  };

  // Calculate overall health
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

  const qualityGates = stage.spec.qualityGates || [];

  return (
    <div
      className={cn(
        buttonVariants({ variant: "ghost" }),
        "pointer-events-none relative flex h-auto w-52 flex-shrink-0 flex-col items-start rounded-2xl border-2 p-4",
        isSelected
          ? "border-primary bg-primary/5 shadow-lg"
          : "border-border bg-card hover:border-border/80 hover:bg-card hover:shadow-md"
      )}
    >
      <Link
        to={routeCDPipelineDetails.fullPath}
        params={params}
        search={{ ...search, environment: stage.spec.name }}
        aria-label={`Select ${stage.spec.name}`}
        aria-current={isSelected ? "true" : undefined}
        className="focus-visible:ring-ring/50 pointer-events-auto absolute inset-0 rounded-2xl outline-none focus-visible:ring-[3px]"
      />

      <div className="absolute top-5 right-5 size-2.5 rounded-full" style={{ backgroundColor: healthDotColor }} />

      <div className="flex items-center gap-2">
        <div
          className={cn(
            "mb-3 flex size-8 items-center justify-center rounded-xl",
            isSelected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
          )}
        >
          <Layers className="size-4" />
        </div>

        <Link
          to={PATH_CDPIPELINE_STAGE_DETAILS_FULL}
          params={linkParams}
          className={cn(ABOVE_STRETCHED_LINK, "text-foreground mb-1 text-sm font-semibold hover:underline")}
        >
          {stage.spec.name}
        </Link>
      </div>
      <div className="text-muted-foreground mt-0.5 mb-3 line-clamp-2 text-start text-xs whitespace-normal">
        {stage.spec.description || "No description"}
      </div>

      <div className="text-muted-foreground border-border mt-3 flex w-full items-center justify-between border-t pt-3 text-xs">
        <span className="flex items-center gap-1">
          <Shield className="size-3" /> {qualityGates.length} quality gates
        </span>
      </div>

      <EnvironmentSecurity params={linkParams} />
    </div>
  );
}
