import { NO_VALUE } from "@/modules/platform/security/components/defectdojo/constants";
import { ENVIRONMENT_SUBJECT } from "@/modules/platform/security/components/defectdojo/copy";
import { SecretsChip } from "@/modules/platform/security/components/defectdojo/SecretsChip";
import { CHIP_TOOLTIP_DELAY_MS } from "@/modules/platform/security/components/shared/chip";
import { defectDojoTarget } from "../../utils";
import { AttentionFigures, FindingsBar, RowStateChip } from "../LevelCells";
import { containerFacts, runningContainer, type RuntimeTableRow } from "./rows";

export function ContainerFindings({ row, max }: { row: RuntimeTableRow; max: number }) {
  const container = runningContainer(row);
  if (!container) {
    return (
      <RowStateChip
        state={row.kind === "container" ? "notRunning" : "noScanData"}
        level="runtime"
        subject={ENVIRONMENT_SUBJECT}
      />
    );
  }
  const { vulnerabilities } = container;
  const { caption, link } = containerFacts(row.environment, container);
  if (!vulnerabilities || !link) return NO_VALUE;
  return <FindingsBar level="runtime" counts={vulnerabilities.counts} max={max} caption={caption} link={link} />;
}

export function ContainerFigures({ row }: { row: RuntimeTableRow }) {
  const container = runningContainer(row);
  if (!container) {
    const reason = row.kind === "container" ? "not running" : "no scan data";
    return <AttentionFigures counts={null} label={`Critical and High: ${reason}`} />;
  }
  const { vulnerabilities, secrets } = container;
  const { label, caption, link } = containerFacts(row.environment, container);
  return (
    <AttentionFigures counts={vulnerabilities?.counts ?? null} label={`Critical and High of ${caption}`} link={link}>
      {secrets && (
        <SecretsChip
          secrets={secrets.counts}
          display="compact"
          size="sm"
          link={defectDojoTarget(secrets.testUrl, `exposed secrets of ${label}`)}
          delayDuration={CHIP_TOOLTIP_DELAY_MS.row}
        />
      )}
    </AttentionFigures>
  );
}
