import {
  ATTENTION_SEVERITIES,
  totalOf,
  type CodebaseScanLevel,
  type DefectDojoScanType,
  type OverviewScan,
  type SeverityCounts,
} from "@my-project/shared";
import type { ReactNode } from "react";
import { OptionalTooltip } from "@/core/components/ui/tooltip";
import { cn } from "@/core/utils/classname";
import { levelCaption } from "@/modules/platform/security/components/defectdojo/copy";
import { projectFindingsTarget } from "@/modules/platform/security/components/defectdojo/ListLinks/targets";
import { SecretsChip } from "@/modules/platform/security/components/defectdojo/SecretsChip";
import { StatusTooltipContent } from "@/modules/platform/security/components/defectdojo/SecurityStatus";
import { statusTooltipLines } from "@/modules/platform/security/components/defectdojo/SecurityStatus/statusCopy";
import { SeverityCountsRow } from "@/modules/platform/security/components/defectdojo/SeverityCountsRow";
import { ChipLinkAnchor } from "@/modules/platform/security/components/shared/ChipLinkAnchor";
import { CHIP_TOOLTIP_DELAY_MS } from "@/modules/platform/security/components/shared/chip";
import { CHIP_LINK_CLASS } from "@/modules/platform/security/components/shared/chipLink";
import { SeverityBar } from "@/modules/platform/security/components/shared/SeverityBar";
import { PROJECT_SUBJECT, projectRowName, rowFigures } from "../../utils/copy";
import { namespaceTargets, type LinkContext } from "../../utils/links";
import {
  isSecretScanType,
  scannedSecrets,
  thirdPartyImage,
  type NamespaceEntry,
  type ProjectRow,
} from "../../utils/model";
import { NamespaceNameLink, NamespaceWhere } from "../NamespaceParts";

/**
 * One line from the `@xl` container width: the name, the bar track, then the chips right after the track. Below it
 * the bar goes under the name and the chips stay at the right. The chips column has one width on every row, so the
 * tracks of a block have one length and its bars one scale: two chips of four digits on a project row, two of three
 * digits and the secrets chip on a namespace row; more chips wrap inside the column.
 */
const ROW_GRID = "grid grid-cols-[minmax(0,1fr)_auto] items-center justify-start gap-x-3 gap-y-1";
const PROJECT_ROW_GRID = cn(ROW_GRID, "@xl:grid-cols-[minmax(8rem,15rem)_minmax(0,40rem)_10.5rem]");
const NAMESPACE_ROW_GRID = cn(ROW_GRID, "@xl:grid-cols-[minmax(8rem,15rem)_minmax(0,40rem)_16rem]");

interface RowPartsProps {
  name: ReactNode;
  where?: ReactNode;
  bar: ReactNode;
  chips: ReactNode;
}

/** The spaces between the parts keep their words apart in the text of a row link; the grid draws none of them. */
function RowParts({ name, where, bar, chips }: RowPartsProps) {
  return (
    <>
      <div className="flex min-w-0 flex-col">
        {name} {where}
      </div>{" "}
      <div className="order-3 col-span-2 min-w-0 @xl:order-none @xl:col-span-1">{bar}</div>{" "}
      <div className="flex flex-wrap items-center justify-end gap-1 @xl:justify-start">{chips}</div>
    </>
  );
}

/** Inert: the row is the link. */
function ProjectChips({
  tool,
  counts,
  label,
}: {
  tool: DefectDojoScanType;
  counts: Readonly<SeverityCounts>;
  label: string;
}) {
  return isSecretScanType(tool) ? (
    <SecretsChip secrets={counts} size="sm" />
  ) : (
    <SeverityCountsRow
      counts={counts}
      label={label}
      only={ATTENTION_SEVERITIES}
      labelStyle="inside"
      activeOnly
      className="gap-x-1"
    />
  );
}

function imageReference(scan: OverviewScan): string | null {
  if (scan.ref.image === null) return null;
  return scan.version ? `${scan.ref.image}:${scan.version}` : scan.ref.image;
}

function rowTip(level: CodebaseScanLevel, tool: DefectDojoScanType, scan: OverviewScan, branch: string) {
  const secrets = isSecretScanType(tool);
  const lines = statusTooltipLines(
    secrets
      ? { state: "data", counts: null, secrets: scan.counts, lastUpload: scan.date }
      : { state: "data", counts: scan.counts, lastUpload: scan.date },
    {
      level,
      subject: PROJECT_SUBJECT,
      extraLines: [
        { kind: "plain", text: [`Default branch ${branch}`, imageReference(scan)].filter(Boolean).join(" · ") },
      ],
    }
  );
  // The row of an exposed-secrets tool says nothing of the vulnerabilities, which another tool scans.
  return <StatusTooltipContent lines={secrets ? lines.filter((line) => line.kind !== "vulnerabilities") : lines} />;
}

export interface ProjectRankedRowProps {
  level: CodebaseScanLevel;
  tool: DefectDojoScanType;
  row: ProjectRow;
  /** The largest Critical plus High of the block: its bars share one scale. */
  scale: number;
  links: LinkContext;
}

export function ProjectRankedRow({ level, tool, row, scale, links }: ProjectRankedRowProps) {
  const { entry, scan, branch, part } = row;
  const image = thirdPartyImage(scan);
  const target = projectFindingsTarget({
    clusterName: links.clusterName,
    namespace: links.namespace,
    project: entry.name,
  });

  return (
    <li data-testid="attention-row">
      <OptionalTooltip title={rowTip(level, tool, scan, branch)} delayDuration={CHIP_TOOLTIP_DELAY_MS.card}>
        <ChipLinkAnchor
          link={target}
          name={projectRowName(entry.name, rowFigures(tool, part.counts), branch, image)}
          className={cn(PROJECT_ROW_GRID, CHIP_LINK_CLASS, "rounded-sm")}
        >
          <RowParts
            name={<span className="text-sm font-medium break-all">{entry.name}</span>}
            where={image && <span className="text-muted-foreground truncate text-xs">{image}</span>}
            bar={<SeverityBar counts={part.counts} only={ATTENTION_SEVERITIES} max={scale} decorative />}
            chips={<ProjectChips tool={tool} counts={part.counts} label={levelCaption(level, entry.name)} />}
          />
        </ChipLinkAnchor>
      </OptionalTooltip>
    </li>
  );
}

export interface NamespaceRankedRowProps {
  entry: NamespaceEntry;
  scale: number;
  links: LinkContext;
}

export function NamespaceRankedRow({ entry, scale, links }: NamespaceRankedRowProps) {
  const { row, name } = entry;
  const vulnerabilities = row.product?.vulnerabilities ?? null;
  const secrets = scannedSecrets(row);
  const targets = namespaceTargets(entry, links);
  const caption = levelCaption("runtime", name);

  return (
    <li className={NAMESPACE_ROW_GRID} data-testid="attention-row">
      <RowParts
        name={<NamespaceNameLink entry={entry} links={links} />}
        where={<NamespaceWhere row={row} links={links} />}
        bar={
          vulnerabilities && (
            <SeverityBar
              counts={vulnerabilities}
              only={ATTENTION_SEVERITIES}
              max={scale}
              caption={caption}
              tooltip={false}
            />
          )
        }
        chips={
          <>
            {vulnerabilities && (
              <SeverityCountsRow
                counts={vulnerabilities}
                label={caption}
                only={ATTENTION_SEVERITIES}
                labelStyle="inside"
                activeOnly
                linkFor={targets.vulnerabilities}
                className="contents"
              />
            )}
            {secrets && totalOf(secrets) > 0 && (
              <SecretsChip
                secrets={secrets}
                truncated={entry.verdict.secrets?.truncated}
                size="sm"
                link={targets.secrets()}
              />
            )}
          </>
        }
      />
    </li>
  );
}
