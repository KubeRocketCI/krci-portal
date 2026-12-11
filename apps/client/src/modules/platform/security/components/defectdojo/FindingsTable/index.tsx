import type { CSSProperties, ReactNode } from "react";
import type { CodebaseScanLevel, ScanFinding } from "@my-project/shared";
import { Badge } from "@/core/components/ui/badge";
import { TableBodyUI, TableCellUI, TableHeadUI, TableHeaderUI, TableRowUI, TableUI } from "@/core/components/ui/table";
import { cn } from "@/core/utils/classname";
import { useClusterStore } from "@/k8s/store";
import { SeverityBadge } from "@/modules/platform/security/components/shared/SeverityBadge";
import { HEAD_CLASS, NO_VALUE } from "../constants";
import { DefectDojoLink } from "../DefectDojoLink";
import { VulnerabilityIdLink, type VulnerabilityLevel } from "../ListLinks";
import { PathText } from "../PathText";
import {
  findingName,
  formatFix,
  formatLocation,
  getFindingStates,
  isLinkableVulnerabilityId,
  ruleLabel,
} from "../utils";

export interface FindingColumn<Finding = ScanFinding> {
  id: string;
  header: ReactNode;
  headClassName?: string;
  /**
   * The width as a share of the columns that have neither a fixed width nor a free one. The table scales the shares of
   * the columns it draws to 100 per cent, so every consumer fills the row, whichever columns it adds.
   */
  share?: number;
  cellClassName?: string;
  cell: (finding: Finding) => ReactNode;
}

interface FindingsTableBaseProps<Finding extends ScanFinding> {
  findings: Finding[];
  /** Accessible name of the table. */
  caption: string;
  /** One more column, after the columns of the level. */
  extraColumn?: FindingColumn<Finding>;
  /**
   * The scan of a finding, which the Vulnerability cell names under the id when the rows of the page hold at least two
   * scans: a line that said the same on every row would only take the room.
   */
  scanTypeOf?: (finding: Finding) => string | null;
}

/** Code findings have a place in the source; image findings have a component and a fix. */
export type FindingsTableLevelProps =
  | { level: "code"; vulnerabilityLevel?: undefined }
  | {
      level: Extract<CodebaseScanLevel, "image">;
      /**
       * The level of the vulnerability list the ids of the findings open: an id of an active finding links to that
       * list, and the DefectDojo icon column stays. Without it the id is the link to DefectDojo and there is no icon column.
       */
      vulnerabilityLevel?: VulnerabilityLevel;
    };

export type FindingsTableProps<Finding extends ScanFinding = ScanFinding> = FindingsTableBaseProps<Finding> &
  FindingsTableLevelProps;

const CELL_CLASS = "px-3 py-2 align-top";

/** The Found in column of the lists beside the three Image columns of this table; their shares make 100. */
export const FOUND_IN_SHARE = 38;

/** A triaged row takes the muted text colour, not an opacity: a faded text fails the contrast check. */
const TRIAGED_ROW_CLASS = "text-muted-foreground";

const SEVERITY_COLUMN: FindingColumn = {
  id: "severity",
  header: "Severity",
  headClassName: "w-24",
  cell: (finding) => <SeverityBadge severity={finding.severity} />,
};

function TriageBadges({ finding }: { finding: ScanFinding }) {
  const states = getFindingStates(finding);

  return (
    states.length > 0 && (
      <span className="inline-flex flex-wrap items-center gap-1">
        {states.map((state) => (
          <Badge key={state} variant="neutral">
            {state}
          </Badge>
        ))}
      </span>
    )
  );
}

export interface IdLinksProps {
  finding: ScanFinding;
  vulnerabilityLevel: VulnerabilityLevel;
  plain?: boolean;
  className?: string;
}

/** Each id as the link to the list of the level; the id of a finding that is not active, or that no search finds, as text. */
export function IdLinks({ finding, vulnerabilityLevel, plain, className }: IdLinksProps) {
  const clusterName = useClusterStore((state) => state.clusterName);

  return (
    <span className={cn("flex flex-wrap gap-x-1 break-words", className)}>
      {finding.vulnerabilityIds.map((id, index) => (
        <span key={id}>
          {isLinkableVulnerabilityId(finding, id) ? (
            <VulnerabilityIdLink clusterName={clusterName} level={vulnerabilityLevel} id={id} plain={plain} />
          ) : (
            <span className={cn(!finding.active && "line-through")}>{id}</span>
          )}
          {index < finding.vulnerabilityIds.length - 1 && ","}
        </span>
      ))}
    </span>
  );
}

/** What every cell of a finding that names it holds: the name, an optional note under it, and the triage states. */
function FindingCell({ finding, note, children }: { finding: ScanFinding; note?: string | null; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {children}
      {note && <span className="text-muted-foreground">{note}</span>}
      <TriageBadges finding={finding} />
    </div>
  );
}

interface VulnerabilityCellProps {
  finding: ScanFinding;
  vulnerabilityLevel?: VulnerabilityLevel;
  /** The scan under the id. */
  note?: string | null;
}

/**
 * The name of a finding. With `vulnerabilityLevel` the row has its DefectDojo icon: the ids link to the list, and a
 * finding with no id shows its title as text. Without it the name is the DefectDojo link.
 */
function VulnerabilityName({ finding, vulnerabilityLevel }: Omit<VulnerabilityCellProps, "note">) {
  const struck = cn(!finding.active && "line-through");
  if (!vulnerabilityLevel) {
    const text = findingName(finding);
    return (
      <DefectDojoLink href={finding.url} label={text} wrap className={struck}>
        {text}
      </DefectDojoLink>
    );
  }
  if (finding.vulnerabilityIds.length === 0) {
    return <span className={cn("break-words", struck)}>{finding.title}</span>;
  }
  return <IdLinks finding={finding} vulnerabilityLevel={vulnerabilityLevel} />;
}

/** The ids, then the scan and the triage states; the ids are struck through when the finding is not active. */
function VulnerabilityCell({ finding, vulnerabilityLevel, note }: VulnerabilityCellProps) {
  return (
    <FindingCell finding={finding} note={note}>
      <VulnerabilityName finding={finding} vulnerabilityLevel={vulnerabilityLevel} />
    </FindingCell>
  );
}

const COMPONENT_COLUMN: FindingColumn = {
  id: "component",
  header: "Component",
  cellClassName: "text-xs break-words",
  cell: (finding) => (
    <>
      {finding.componentName ?? NO_VALUE}
      {finding.componentVersion && <span className="text-muted-foreground"> {finding.componentVersion}</span>}
    </>
  ),
};

const FIX_COLUMN: FindingColumn = {
  id: "fix",
  header: "Fix",
  cellClassName: "text-xs break-words",
  cell: formatFix,
};

/**
 * The shares of the Image columns. A list sizes every column beside its Found in column. The panel of a scan sizes
 * the id and the component and leaves Fix free, so Fix takes the rest and the fixed Severity and icon columns keep
 * their widths: a table with a width on every column stretches each of them by the same factor.
 */
const IMAGE_SHARES = {
  list: { vulnerability: 18, component: 28, fix: 16 },
  panel: { vulnerability: 22, component: 38, fix: undefined },
} as const;

const LOCATION_COLUMN: FindingColumn = {
  id: "location",
  header: "File : line",
  share: 22,
  cellClassName: "text-muted-foreground text-xs break-words",
  cell: (finding) => <PathText text={formatLocation(finding)} />,
};

/**
 * The icon link at the end of the row, under the Test and Product links of the toolbar of a scan's panel. It is as tall
 * as its icon and centred on the first line: at the 36 px of a cell link a one-line row grows by 16 px and the icon sits
 * below the line.
 */
const LINK_COLUMN: FindingColumn = {
  id: "link",
  header: <span className="sr-only">DefectDojo</span>,
  headClassName: "w-16 text-right",
  cellClassName: "text-right",
  cell: (finding) => (
    <DefectDojoLink href={finding.url} label={`Finding ${finding.title}`} className="h-auto align-middle" />
  ),
};

/** Rule: the title without its file, as the link to the finding in DefectDojo, described by the whole title. */
const RULE_COLUMN: FindingColumn = {
  id: "rule",
  header: "Rule",
  cellClassName: "text-xs",
  cell: (finding) => {
    const rule = ruleLabel(finding);

    return (
      <FindingCell finding={finding}>
        <DefectDojoLink
          href={finding.url}
          label={rule}
          description={finding.title}
          wrap
          className={cn(!finding.active && "line-through")}
        >
          {rule}
        </DefectDojoLink>
      </FindingCell>
    );
  },
};

/**
 * The columns of a level. Their widths are shares beside the fixed ones of the Severity and the icon; the table
 * narrows each share in proportion to leave room for the fixed columns.
 */
function columnsOf<Finding extends ScanFinding>({
  level,
  vulnerabilityLevel,
  hasExtraColumn,
  note,
}: {
  level: CodebaseScanLevel;
  vulnerabilityLevel?: VulnerabilityLevel;
  hasExtraColumn: boolean;
  note?: (finding: Finding) => string | null;
}): FindingColumn<Finding>[] {
  if (level === "code") {
    return [SEVERITY_COLUMN, RULE_COLUMN, LOCATION_COLUMN];
  }

  // The panel of a scan: the icon column, which comes with `vulnerabilityLevel`, and no column of the caller's own.
  const shares = IMAGE_SHARES[vulnerabilityLevel && !hasExtraColumn ? "panel" : "list"];
  const vulnerability: FindingColumn<Finding> = {
    id: "vulnerability",
    header: "Vulnerability",
    share: shares.vulnerability,
    cellClassName: "text-xs",
    cell: (finding) => (
      <VulnerabilityCell finding={finding} vulnerabilityLevel={vulnerabilityLevel} note={note?.(finding)} />
    ),
  };

  return [
    SEVERITY_COLUMN,
    vulnerability,
    { ...COMPONENT_COLUMN, share: shares.component },
    { ...FIX_COLUMN, share: shares.fix },
  ];
}

/** The width of a column of a share: the shares sum to 100, unless a column without a width is left to take the rest. */
function widthOf(column: FindingColumn<never>, columns: FindingColumn<never>[]): CSSProperties | undefined {
  if (column.share === undefined) return undefined;
  const hasFreeColumn = columns.some(({ share, headClassName }) => share === undefined && headClassName === undefined);
  const total = hasFreeColumn ? 100 : columns.reduce((sum, { share = 0 }) => sum + share, 0);
  return { width: `${Number(((column.share * 100) / total).toFixed(2))}%` };
}

/**
 * The findings of a scan or a list. A finding that is not active is muted and struck through, with its triage states.
 * The id or the rule of each links to DefectDojo, or the id to its list where `vulnerabilityLevel` says so.
 */
export function FindingsTable<Finding extends ScanFinding>({
  findings,
  level,
  vulnerabilityLevel,
  caption,
  extraColumn,
  scanTypeOf,
}: FindingsTableProps<Finding>) {
  const scans = new Set(scanTypeOf ? findings.map(scanTypeOf).filter(Boolean) : []);
  const levelColumns = columnsOf<Finding>({
    level,
    vulnerabilityLevel,
    hasExtraColumn: extraColumn !== undefined,
    note: scans.size > 1 ? scanTypeOf : undefined,
  });
  const columns: FindingColumn<Finding>[] = [
    ...levelColumns,
    ...(extraColumn ? [extraColumn] : []),
    ...(vulnerabilityLevel ? [LINK_COLUMN] : []),
  ];

  return (
    <TableUI aria-label={caption}>
      <TableHeaderUI>
        <TableRowUI>
          {columns.map((column) => (
            <TableHeadUI
              key={column.id}
              scope="col"
              className={cn(HEAD_CLASS, column.headClassName)}
              style={widthOf(column, columns)}
            >
              {column.header}
            </TableHeadUI>
          ))}
        </TableRowUI>
      </TableHeaderUI>
      <TableBodyUI>
        {findings.map((finding) => (
          <TableRowUI key={finding.url} className={cn(!finding.active && TRIAGED_ROW_CLASS)}>
            {columns.map((column) => (
              <TableCellUI key={column.id} className={cn(CELL_CLASS, column.cellClassName)}>
                {column.cell(finding)}
              </TableCellUI>
            ))}
          </TableRowUI>
        ))}
      </TableBodyUI>
    </TableUI>
  );
}
