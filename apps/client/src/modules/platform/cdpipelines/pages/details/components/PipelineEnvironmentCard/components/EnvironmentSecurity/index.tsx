import {
  DEFECTDOJO_SEVERITIES,
  hasActiveFindings,
  totalOf,
  type PipelineEnvironmentRuntime,
  type SeverityCounts,
} from "@my-project/shared";
import { Link } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { LoadingSpinner } from "@/core/components/ui/LoadingSpinner";
import { Skeleton } from "@/core/components/ui/skeleton";
import { ABOVE_STRETCHED_LINK } from "@/core/constants/stretched-link";
import { cn } from "@/core/utils/classname";
import { plural } from "@/core/utils/format/plural";
import { usePipelineEnvironments } from "@/modules/platform/cdpipelines/pages/details/hooks/usePipelineEnvironments";
import { PATH_CDPIPELINE_STAGE_DETAILS_FULL } from "@/modules/platform/cdpipelines/pages/stage-details/route";
import { ActiveFindingsLine } from "@/modules/platform/security/components/defectdojo/ActiveFindingsLine";
import {
  DEFECTDOJO_STATE_TEXT,
  SECRETS_TRUNCATED_NOTE,
} from "@/modules/platform/security/components/defectdojo/constants";
import { DashLine, FailedLine } from "@/modules/platform/security/components/defectdojo/StateBlocks";

/** At least two lines in every state and in the skeleton card, so the cards keep their height when the answer comes. */
const SECURITY_ROW_CLASS = "mt-2 flex min-h-11 w-full";

const NO_SCAN_DATA: PipelineEnvironmentRuntime = { state: "noScanData" };

export interface EnvironmentSecurityProps {
  /** The route parameters of the Stage page. */
  params: { clusterName: string; namespace: string; cdPipeline: string; stage: string };
}

function countsText(counts: Readonly<SeverityCounts>): string {
  return DEFECTDOJO_SEVERITIES.filter((severity) => counts[severity] > 0)
    .map((severity) => `${severity} ${counts[severity]}`)
    .join(", ");
}

/** The row as text: the accessible name and the tooltip of its link. */
function runtimeText(runtime: PipelineEnvironmentRuntime): string {
  if (runtime.state !== "data") {
    return DEFECTDOJO_STATE_TEXT[runtime.state];
  }
  const secrets = totalOf(runtime.secrets);
  return [
    hasActiveFindings(runtime.vulnerabilities) ? `Vulnerabilities ${countsText(runtime.vulnerabilities)}` : null,
    secrets > 0 ? plural(secrets, "secret") : null,
    runtime.secretsTruncated ? SECRETS_TRUNCATED_NOTE : null,
  ]
    .filter((part) => part !== null)
    .join("; ");
}

function RuntimeFindings({ runtime, stage }: { runtime: PipelineEnvironmentRuntime; stage: string }) {
  switch (runtime.state) {
    case "data":
      return (
        <ActiveFindingsLine
          vulnerabilities={runtime.vulnerabilities}
          secrets={totalOf(runtime.secrets)}
          label={`Vulnerabilities of ${stage}`}
          chipsClassName="contents"
        />
      );
    case "noScanData":
      return <DashLine reason={DEFECTDOJO_STATE_TEXT.noScanData} />;
    default:
      return <span>{DEFECTDOJO_STATE_TEXT[runtime.state]}</span>;
  }
}

function EnvironmentFindings({ params }: EnvironmentSecurityProps) {
  const { namespace, cdPipeline, stage } = params;
  const query = usePipelineEnvironments({ namespace, cdPipeline });
  const answer = query.data;
  const failed = (reason: string) => (
    <FailedLine
      reason={reason}
      onRetry={() => void query.refetch()}
      isRetrying={query.isFetching}
      retryClassName={ABOVE_STRETCHED_LINK}
    />
  );

  if (answer === undefined) {
    return query.isError ? failed(DEFECTDOJO_STATE_TEXT.loadFailed) : <LoadingSpinner size={16} />;
  }
  if (answer.state === "notConfigured") {
    return <DashLine reason={DEFECTDOJO_STATE_TEXT.notConfigured} />;
  }
  if (answer.state === "unreachable") {
    return failed(DEFECTDOJO_STATE_TEXT.unreachable);
  }

  // A Stage created after the answer has no runtime test yet; the next fetch reads it.
  const runtime = answer.environments.find((environment) => environment.stage === stage)?.runtime ?? NO_SCAN_DATA;
  const label = `Security findings of ${stage}: ${runtimeText(runtime)}`;
  return (
    <Link
      to={PATH_CDPIPELINE_STAGE_DETAILS_FULL}
      params={params}
      search={{ tab: "overview" }}
      aria-label={label}
      title={label}
      className={cn(
        ABOVE_STRETCHED_LINK,
        "focus-visible:ring-ring flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-sm focus-visible:ring-2 focus-visible:outline-none"
      )}
    >
      <RuntimeFindings runtime={runtime} stage={stage} />
    </Link>
  );
}

/** The active runtime findings of an Environment on its card: they open the Overview tab of its Stage. */
export function EnvironmentSecurity({ params }: EnvironmentSecurityProps) {
  return (
    <div
      className={cn(SECURITY_ROW_CLASS, "text-muted-foreground items-start gap-1.5 text-xs whitespace-normal")}
      data-testid={`environment-security-${params.stage}`}
    >
      <ShieldAlert className="mt-0.5 size-3 shrink-0" aria-hidden />
      <EnvironmentFindings params={params} />
    </div>
  );
}

export function EnvironmentSecuritySkeleton() {
  return (
    <div className={SECURITY_ROW_CLASS}>
      <Skeleton className="h-3 w-32" />
    </div>
  );
}
