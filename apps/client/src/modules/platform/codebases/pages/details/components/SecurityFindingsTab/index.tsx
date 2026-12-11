import { CODEBASE_SCAN_LEVELS, DEFECTDOJO_SEVERITIES, type CodebaseFindingsInput } from "@my-project/shared";
import { LoadingSpinner } from "@/core/components/ui/LoadingSpinner";
import {
  LoadFailedState,
  NotConfiguredState,
  UnreachableState,
} from "@/modules/platform/security/components/defectdojo/StateBlocks";
import { levelVerdicts } from "@/modules/platform/security/components/defectdojo/SecurityStatus/levelVerdicts";
import { BarLegend } from "@/modules/platform/security/components/shared/SeverityBar";
import { VERDICT_SWATCH_CLASS } from "@/modules/platform/security/components/shared/SeverityBar/segments";
import { LevelCards } from "./components/LevelCards";
import { RuntimeTable } from "./components/RuntimeTable";
import { ScanTable } from "./components/ScanTable";
import { useCodebaseFindings } from "./hooks/useCodebaseFindings";
import type { FindingsData } from "./levels";
import type { SecurityFindingsFocus } from "./types";

const SEVERITY_LEGEND = DEFECTDOJO_SEVERITIES.map((severity) => ({
  label: severity,
  swatchClassName: VERDICT_SWATCH_CLASS[severity],
}));

export interface SecurityFindingsTabProps {
  codebaseName: string;
  namespace: string;
  /** The Environment the page was opened for, from the route search. `null`: none. */
  focus: SecurityFindingsFocus | null;
}

interface FindingsLevelsProps {
  findings: FindingsData;
  codebase: CodebaseFindingsInput;
  focus: SecurityFindingsFocus | null;
}

function FindingsLevels({ findings, codebase, focus }: FindingsLevelsProps) {
  return (
    <div className="flex flex-col gap-6">
      <LevelCards verdicts={levelVerdicts(findings)} codebaseName={codebase.name} />
      <BarLegend items={SEVERITY_LEGEND} />
      {CODEBASE_SCAN_LEVELS.map((level) => (
        <ScanTable key={level} level={level} codebase={codebase} findings={findings} focus={focus} />
      ))}
      <RuntimeTable codebase={codebase} runtime={findings.levels.runtime} focus={focus} />
    </div>
  );
}

/**
 * Tab "Security Findings" of the codebase page: the Code and Image scans of the default branch, the other branches on
 * request, and the containers that run in its Environments, from DefectDojo. The rest of the page works in every
 * state of DefectDojo.
 */
export function SecurityFindingsTab({ codebaseName, namespace, focus }: SecurityFindingsTabProps) {
  const codebase: CodebaseFindingsInput = { namespace, name: codebaseName };
  const query = useCodebaseFindings(codebase);
  const findings = query.data;

  if (findings === undefined) {
    return query.isError ? (
      <LoadFailedState
        message={query.error.message}
        onRetry={() => void query.refetch()}
        isRetrying={query.isFetching}
      />
    ) : (
      <div className="flex items-center justify-center p-12">
        <LoadingSpinner />
      </div>
    );
  }

  switch (findings.state) {
    case "notConfigured":
      return <NotConfiguredState />;
    case "unreachable":
      return <UnreachableState onRetry={() => void query.refetch()} isRetrying={query.isFetching} />;
    case "data":
      return <FindingsLevels findings={findings} codebase={codebase} focus={focus} />;
  }
}
