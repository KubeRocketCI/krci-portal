import {
  isRunningEnvironmentContainer,
  type EnvironmentApplication,
  type EnvironmentSummaryInput,
  type RunningEnvironmentContainer,
} from "@my-project/shared";
import { TextWithTooltip } from "@/core/components/TextWithTooltip";
import { LoadingSpinner } from "@/core/components/ui/LoadingSpinner";
import { useEnvironmentSummary } from "@/modules/platform/cdpipelines/pages/stage-details/hooks/useEnvironmentSummary";
import { ActiveFindingsLine } from "@/modules/platform/security/components/defectdojo/ActiveFindingsLine";
import { DEFECTDOJO_STATE_TEXT } from "@/modules/platform/security/components/defectdojo/constants";
import { CodebaseLink } from "@/modules/platform/security/components/defectdojo/FoundIn";
import { DashLine, FailedLine } from "@/modules/platform/security/components/defectdojo/StateBlocks";

export interface SecurityColumnProps {
  environment: EnvironmentSummaryInput;
  /** The portal cluster the link opens in. */
  clusterName: string;
  codebase: string;
}

function ContainerLine({ container, named }: { container: RunningEnvironmentContainer; named: boolean }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      {named && <TextWithTooltip text={container.container} className="text-muted-foreground max-w-40 text-xs" />}
      <ActiveFindingsLine
        vulnerabilities={container.vulnerabilities}
        secrets={container.secrets ?? 0}
        label={`Vulnerabilities of ${container.container}`}
      />
    </div>
  );
}

function ApplicationFindings({ application }: { application: EnvironmentApplication }) {
  if (application.state !== "data") {
    return <DashLine reason={DEFECTDOJO_STATE_TEXT[application.state]} />;
  }

  // A closed test stays in DefectDojo: the containers that no longer run get no line beside running ones.
  const running = application.containers.filter(isRunningEnvironmentContainer);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {running.map((container) => (
        <ContainerLine
          key={`${container.workload}/${container.container}`}
          container={container}
          named={running.length > 1}
        />
      ))}
    </div>
  );
}

function EnvironmentFindings({ environment, codebase }: Omit<SecurityColumnProps, "clusterName">) {
  const query = useEnvironmentSummary(environment);
  const summary = query.data;
  const retry = { onRetry: () => void query.refetch(), isRetrying: query.isFetching };

  if (summary === undefined) {
    return query.isError ? (
      <FailedLine reason={DEFECTDOJO_STATE_TEXT.loadFailed} {...retry} />
    ) : (
      <LoadingSpinner size={16} />
    );
  }
  if (summary.state === "notConfigured") {
    return <DashLine reason={DEFECTDOJO_STATE_TEXT.notConfigured} />;
  }
  if (summary.state === "unreachable") {
    return <FailedLine reason={DEFECTDOJO_STATE_TEXT.unreachable} {...retry} />;
  }
  if (summary.state === "noScanData") {
    return <DashLine reason={DEFECTDOJO_STATE_TEXT.noScanData} />;
  }
  if (summary.applications === null) {
    return <DashLine reason="Applications cannot be read" />;
  }

  const application = summary.applications.find((entry) => entry.codebase === codebase);
  return application ? (
    <ApplicationFindings application={application} />
  ) : (
    <DashLine reason={DEFECTDOJO_STATE_TEXT.noScanData} />
  );
}

export function SecurityColumn({ environment, clusterName, codebase }: SecurityColumnProps) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <EnvironmentFindings environment={environment} codebase={codebase} />
      <CodebaseLink
        clusterName={clusterName}
        namespace={environment.namespace}
        codebase={codebase}
        environment={{ cdPipeline: environment.cdPipeline, stage: environment.stage }}
        iconOnly
      />
    </div>
  );
}
