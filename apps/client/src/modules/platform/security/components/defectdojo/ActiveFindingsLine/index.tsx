import { hasActiveEnvironmentFindings, hasActiveFindings, type SeverityCounts } from "@my-project/shared";
import { TextWithTooltip } from "@/core/components/TextWithTooltip";
import { plural } from "@/core/utils/format/plural";
import { DEFECTDOJO_STATE_TEXT } from "../constants";
import { SeverityCountsRow } from "../SeverityCountsRow";

export interface ActiveFindingsLineProps {
  /** Active vulnerabilities by severity; `null`: no vulnerability report. */
  vulnerabilities: Readonly<SeverityCounts> | null;
  /** Active exposed secrets, never added to the vulnerabilities. */
  secrets: number;
  label: string;
  chipsClassName?: string;
}

/** The parts of one line of runtime findings, laid out by the caller: a chip per severity, the secrets apart, or Clean. */
export function ActiveFindingsLine({ vulnerabilities, secrets, label, chipsClassName }: ActiveFindingsLineProps) {
  return (
    <>
      {vulnerabilities !== null && hasActiveFindings(vulnerabilities) && (
        <SeverityCountsRow counts={vulnerabilities} label={label} activeOnly className={chipsClassName} />
      )}
      {vulnerabilities === null && (
        <TextWithTooltip text="No vulnerability report" className="text-muted-foreground text-xs" />
      )}
      {secrets > 0 && (
        <TextWithTooltip text={plural(secrets, "secret")} className="text-destructive text-xs font-medium" />
      )}
      {vulnerabilities !== null && !hasActiveEnvironmentFindings({ vulnerabilities, secrets }) && (
        <TextWithTooltip text={DEFECTDOJO_STATE_TEXT.clean} className="text-muted-foreground text-xs" />
      )}
    </>
  );
}
