import type { EnvironmentSummaryInput } from "@my-project/shared";
import { cn } from "@/core/utils/classname";
import { useEnvironmentSummary } from "@/modules/platform/cdpipelines/pages/stage-details/hooks/useEnvironmentSummary";
import { projectFindingsTarget } from "@/modules/platform/security/components/defectdojo/ListLinks/targets";
import { SecurityStatus } from "@/modules/platform/security/components/defectdojo/SecurityStatus";
import { environmentLabel } from "@/modules/platform/security/components/defectdojo/utils";
import { CHIP_TOOLTIP_DELAY_MS } from "@/modules/platform/security/components/shared/chip";
import { PLAIN_CHIP_LINKS_CLASS } from "@/modules/platform/security/components/shared/chipLink";
import { describeApplication } from "./applicationStatus";

export interface SecurityColumnProps {
  environment: EnvironmentSummaryInput;
  /** The portal cluster the link opens in. */
  clusterName: string;
  codebase: string;
}

/**
 * The Security cell of an Application: its status element, one link to the Security Findings tab of its Project on this
 * Environment.
 */
export function SecurityColumn({ environment, clusterName, codebase }: SecurityColumnProps) {
  const query = useEnvironmentSummary(environment);
  const { namespace, cdPipeline, stage } = environment;

  return (
    <SecurityStatus
      value={describeApplication(query, codebase)}
      level="runtime"
      subject="this Application"
      size="sm"
      delayDuration={CHIP_TOOLTIP_DELAY_MS.row}
      link={projectFindingsTarget({
        clusterName,
        namespace,
        project: codebase,
        environment: { cdPipeline, stage },
        linkLabel: `security findings of ${codebase} in ${environmentLabel({ cdPipeline, stage })}`,
      })}
      onRetry={() => void query.refetch()}
      isRetrying={query.isFetching}
      className={cn("max-w-full flex-wrap", PLAIN_CHIP_LINKS_CLASS)}
    />
  );
}
