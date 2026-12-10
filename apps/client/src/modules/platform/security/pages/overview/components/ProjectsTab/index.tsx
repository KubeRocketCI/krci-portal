import { hasActiveFindings, moreSeverePart, newestDate, totalOf, type CodebaseScanLevel } from "@my-project/shared";
import { Card } from "@/core/components/ui/card";
import { TableBodyUI, TableCellUI, TableHeadUI, TableHeaderUI, TableRowUI, TableUI } from "@/core/components/ui/table";
import { cn } from "@/core/utils/classname";
import { CELL_CLASS, HEAD_CLASS, LEVEL_META } from "@/modules/platform/security/components/defectdojo/constants";
import { DEFAULT_BRANCH_UNKNOWN, levelCaption } from "@/modules/platform/security/components/defectdojo/copy";
import { DefectDojoLink } from "@/modules/platform/security/components/defectdojo/DefectDojoLink";
import { CodebaseLink } from "@/modules/platform/security/components/defectdojo/FoundIn";
import { projectFindingsTarget } from "@/modules/platform/security/components/defectdojo/ListLinks/targets";
import { SecretsChip } from "@/modules/platform/security/components/defectdojo/SecretsChip";
import { SecurityStatus } from "@/modules/platform/security/components/defectdojo/SecurityStatus";
import { toSecurityStatus } from "@/modules/platform/security/components/defectdojo/SecurityStatus/toSecurityStatus";
import { SeverityCountsRow } from "@/modules/platform/security/components/defectdojo/SeverityCountsRow";
import { formatScanTime } from "@/modules/platform/security/components/defectdojo/utils";
import { CHIP_TOOLTIP_DELAY_MS } from "@/modules/platform/security/components/shared/chip";
import { PROJECT_SUBJECT, defectDojoScanLabel, noMatchText } from "../../utils/copy";
import type { LinkContext } from "../../utils/links";
import type { ProjectEntry, ScanVerdict } from "../../utils/model";
import { MutedZero, Note, NoValue } from "../Note";

interface LevelCellProps {
  entry: ProjectEntry;
  level: CodebaseScanLevel;
  verdict: ScanVerdict;
  links: LinkContext;
  /** A state other than Active: the counts of that state, never a verdict. */
  triaged: boolean;
}

/** Under a state other than Active: the counts of that state, the exposed secrets apart. */
function TriagedCounts({ verdict, caption }: { verdict: ScanVerdict; caption: string }) {
  const { vulnerabilities, secrets } = verdict;
  if (!vulnerabilities && !secrets) return <NoValue />;
  const vulnerable = vulnerabilities !== null && hasActiveFindings(vulnerabilities.counts);
  const secretCount = secrets ? totalOf(secrets.counts) : 0;
  if (!vulnerable && secretCount === 0) return <MutedZero />;
  return (
    <>
      {vulnerable && <SeverityCountsRow counts={vulnerabilities.counts} label={caption} activeOnly />}
      {secrets && secretCount > 0 && <SecretsChip secrets={secrets.counts} size="sm" />}
    </>
  );
}

function LevelCell({ entry, level, verdict, links, triaged }: LevelCellProps) {
  const scan = moreSeverePart(verdict)?.part.ref ?? undefined;
  const caption = levelCaption(level, `default branch of ${entry.name}`);
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {triaged ? (
        <TriagedCounts verdict={verdict} caption={caption} />
      ) : (
        <SecurityStatus
          value={toSecurityStatus(verdict)}
          caption={caption}
          level={level}
          subject={PROJECT_SUBJECT}
          size="sm"
          link={
            entry.known
              ? projectFindingsTarget({
                  clusterName: links.clusterName,
                  namespace: links.namespace,
                  project: entry.name,
                  linkLabel: `security findings of ${entry.name}`,
                })
              : undefined
          }
          delayDuration={CHIP_TOOLTIP_DELAY_MS.row}
        />
      )}
      {scan && <DefectDojoLink href={scan.testUrl} label={defectDojoScanLabel(level, entry.name)} />}
    </span>
  );
}

/** Shares of the table, so that the columns keep their proportions at any width; the levels share the rest. */
const WIDTH = { project: "w-[24%]", branch: "w-[12%]", lastUpload: "w-[20%]" } as const;

export interface ProjectsTabProps {
  entries: ProjectEntry[];
  levels: readonly CodebaseScanLevel[];
  links: LinkContext;
  triaged: boolean;
}

/** One row per project: its default branch and the verdict of that branch at each level in view. */
export function ProjectsTab({ entries, levels, links, triaged }: ProjectsTabProps) {
  if (entries.length === 0) {
    return <Note>{noMatchText("code")}</Note>;
  }
  return (
    <Card className="p-0">
      <TableUI aria-label="Default-branch verdicts by project" className="min-w-[44rem]">
        <TableHeaderUI>
          <TableRowUI>
            <TableHeadUI scope="col" className={cn(HEAD_CLASS, WIDTH.project)}>
              Project
            </TableHeadUI>
            <TableHeadUI scope="col" className={cn(HEAD_CLASS, WIDTH.branch, "whitespace-normal")}>
              Default branch
            </TableHeadUI>
            {levels.map((level) => (
              <TableHeadUI key={level} scope="col" className={HEAD_CLASS}>
                {LEVEL_META[level].label}
              </TableHeadUI>
            ))}
            <TableHeadUI scope="col" className={cn(HEAD_CLASS, WIDTH.lastUpload)}>
              Last upload
            </TableHeadUI>
          </TableRowUI>
        </TableHeaderUI>
        <TableBodyUI>
          {entries.map((entry) => (
            <TableRowUI key={entry.name} data-testid={`project-row-${entry.name}`}>
              <TableCellUI className={cn(CELL_CLASS, "break-all")}>
                {entry.known ? (
                  <CodebaseLink clusterName={links.clusterName} namespace={links.namespace} codebase={entry.name} />
                ) : (
                  entry.name
                )}
              </TableCellUI>
              <TableCellUI className={cn(CELL_CLASS, "text-muted-foreground text-xs break-all")}>
                {entry.defaultBranch ?? DEFAULT_BRANCH_UNKNOWN}
              </TableCellUI>
              {levels.map((level) => {
                const verdict = entry.verdicts[level];
                return (
                  <TableCellUI key={level} className={CELL_CLASS}>
                    {verdict ? (
                      <LevelCell entry={entry} level={level} verdict={verdict} links={links} triaged={triaged} />
                    ) : (
                      <NoValue />
                    )}
                  </TableCellUI>
                );
              })}
              <TableCellUI className={cn(CELL_CLASS, "text-muted-foreground text-xs")}>
                {formatScanTime(newestDate(levels.map((level) => entry.verdicts[level]?.lastUpload)))}
              </TableCellUI>
            </TableRowUI>
          ))}
        </TableBodyUI>
      </TableUI>
    </Card>
  );
}
