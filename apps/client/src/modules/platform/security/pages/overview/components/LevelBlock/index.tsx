import {
  BAR_VERDICTS,
  DEFECTDOJO_LEVEL_SCAN_TYPES,
  type DefectDojoLevel,
  type DefectDojoScanType,
} from "@my-project/shared";
import { ArrowRight, KeyRound } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { CellLink } from "@/core/components/Table/components/CellLink";
import { Card } from "@/core/components/ui/card";
import { OptionalTooltip, Tooltip } from "@/core/components/ui/tooltip";
import { isPlainClick } from "@/core/utils/reveal";
import { cn } from "@/core/utils/classname";
import { LEVEL_META } from "@/modules/platform/security/components/defectdojo/constants";
import { NoScanDataState } from "@/modules/platform/security/components/defectdojo/StateBlocks";
import { uploadDate } from "@/modules/platform/security/components/defectdojo/utils";
import { CHIP_TOOLTIP_DELAY_MS } from "@/modules/platform/security/components/shared/chip";
import { BarLegend } from "@/modules/platform/security/components/shared/SeverityBar";
import {
  VERDICT_SWATCH_CLASS,
  verdictSegments,
} from "@/modules/platform/security/components/shared/SeverityBar/segments";
import { StackedProgressBar } from "@/modules/platform/security/components/shared/StackedProgressBar";
import { PATH_EXPOSED_SECRETS_FULL } from "@/modules/platform/security/pages/exposed-secrets/route";
import { PATH_SECURITY_OVERVIEW_FULL, type OverviewTab } from "../../route";
import {
  allLinkText,
  attentionRest,
  blockName,
  cleanFigureTooltip,
  exposedSecretsFigure,
  headerCaption,
  listName,
  noMatchText,
  noScanFigure,
  noScanSubject,
  notRunningFigure,
  subGroupName,
  verdictBarName,
  verdictRule,
} from "../../utils/copy";
import type { LinkContext } from "../../utils/links";
import {
  blockShape,
  type LevelSummary,
  type RuntimeBlock,
  type ScanLevelBlock,
  type ToolGroup,
} from "../../utils/model";
import { Note } from "../Note";
import { PartLoading } from "../PartState";
import { NamespaceRankedRow, ProjectRankedRow } from "../RankedRows";

/** A tooltip trigger that is no control: reachable by Tab, with the focus ring of a link. */
const FOCUSABLE_TEXT = "w-fit rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

interface FrameProps {
  level: DefectDojoLevel;
  /** The one tool with attention rows: its name joins the header. */
  tool?: DefectDojoScanType;
  children: ReactNode;
}

function Frame({ level, tool, children }: FrameProps) {
  const { icon: Icon, label } = LEVEL_META[level];
  return (
    <Card
      role="region"
      aria-label={blockName(level)}
      className="@container space-y-3 p-4"
      data-testid={`level-${level}`}
    >
      <h3 className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
        <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden />
        <span className="font-semibold">{label}</span>
        <span className="text-muted-foreground">{headerCaption(level, tool)}</span>
      </h3>
      {children}
    </Card>
  );
}

interface AllLinkProps {
  level: DefectDojoLevel;
  clusterName: string;
  onOpenTab: (tab: OverviewTab) => void;
}

/** Opens the tab of the level on this page: the scroll stays, and the page reveals the tabs. */
function AllLink({ level, clusterName, onOpenTab }: AllLinkProps) {
  const tab: OverviewTab = level === "runtime" ? "namespaces" : "codebases";
  return (
    <CellLink
      to={PATH_SECURITY_OVERVIEW_FULL}
      params={{ clusterName }}
      search={(previous) => ({ ...previous, tab })}
      resetScroll={false}
      onClick={(event: MouseEvent) => {
        if (isPlainClick(event)) onOpenTab(tab);
      }}
      icon={ArrowRight}
      text={allLinkText(level)}
      className="w-auto text-xs"
    />
  );
}

/** The verdict bar with its legend. A single bucket is the legend alone; Clean carries the last-upload tooltip. */
function VerdictFigure({ level, summary, inline }: { level: DefectDojoLevel; summary: LevelSummary; inline: boolean }) {
  const present = BAR_VERDICTS.filter((bucket) => summary.buckets[bucket] > 0);
  if (present.length === 0) return null;

  const legend = (
    <BarLegend
      items={present.map((bucket) => ({
        label: bucket,
        swatchClassName: VERDICT_SWATCH_CLASS[bucket],
        value: summary.buckets[bucket],
      }))}
      withValues
    />
  );
  if (present.length === 1) {
    const tip = present[0] === "Clean" ? cleanFigureTooltip(uploadDate(summary.lastUpload)) : undefined;
    return (
      <OptionalTooltip title={tip} delayDuration={CHIP_TOOLTIP_DELAY_MS.card}>
        <div tabIndex={tip ? 0 : undefined} className={FOCUSABLE_TEXT}>
          {legend}
        </div>
      </OptionalTooltip>
    );
  }
  return (
    <div className={cn("space-y-1.5", inline && "w-64 max-w-full")}>
      <StackedProgressBar
        segments={verdictSegments(summary.buckets)}
        total={present.reduce((sum, bucket) => sum + summary.buckets[bucket], 0)}
        form="thin"
        tooltip={false}
        caption={verdictBarName(level)}
      />
      {legend}
    </div>
  );
}

interface SummaryProps {
  level: DefectDojoLevel;
  summary: LevelSummary;
  inline: boolean;
  secrets?: ReactNode;
}

function Summary({ level, summary, inline, secrets }: SummaryProps) {
  const figures = [
    summary.buckets["No scan data"] > 0 ? noScanFigure(summary.buckets["No scan data"], level) : null,
    level === "runtime" && summary.buckets["Not running"] > 0 ? notRunningFigure(summary.buckets["Not running"]) : null,
  ].filter((figure): figure is string => figure !== null);

  return (
    <div className={inline ? "flex flex-wrap items-center gap-x-6 gap-y-2" : "space-y-2"} data-testid="level-summary">
      <Tooltip title={verdictRule(level)} delayDuration={CHIP_TOOLTIP_DELAY_MS.card}>
        <p tabIndex={0} className={FOCUSABLE_TEXT}>
          <span className="text-3xl leading-none font-semibold tabular-nums">{summary.attention}</span>{" "}
          <span className="text-muted-foreground text-sm">
            {attentionRest(summary.attention, summary.total, level)}
          </span>
        </p>
      </Tooltip>
      <VerdictFigure level={level} summary={summary} inline={inline} />
      {figures.map((figure) => (
        <p key={figure} className="text-muted-foreground text-xs">
          {figure}
        </p>
      ))}
      {secrets}
    </div>
  );
}

export interface LevelBlockProps {
  level: DefectDojoLevel;
  loading?: boolean;
  /** `null`: the part holds no scan data. */
  block: ScanLevelBlock | RuntimeBlock | null;
  links: LinkContext;
  /** The place picked in the bar: the exposed-secrets figure opens its list on it. */
  place?: { cluster?: string[]; namespace?: string };
  onOpenTab: (tab: OverviewTab) => void;
}

function NoScanDataBlock({ level }: { level: DefectDojoLevel }) {
  return (
    <Frame level={level}>
      <NoScanDataState
        producer={LEVEL_META[level].producer}
        what={LEVEL_META[level].findings}
        subject={noScanSubject(level)}
      />
    </Frame>
  );
}

export function LevelBlock({ level, loading = false, block, links, place, onOpenTab }: LevelBlockProps) {
  if (loading) {
    return (
      <Frame level={level}>
        <PartLoading />
      </Frame>
    );
  }
  if (block === null) {
    return <NoScanDataBlock level={level} />;
  }

  const shape = blockShape(block.summary);
  if (shape === "noScanData") {
    return <NoScanDataBlock level={level} />;
  }
  if (shape === "noMatch") {
    return (
      <Frame level={level}>
        <Note>{noMatchText(level)}</Note>
      </Frame>
    );
  }

  const secrets =
    block.level === "runtime" && block.secrets.count > 0 ? (
      <CellLink
        to={PATH_EXPOSED_SECRETS_FULL}
        params={{ clusterName: links.clusterName }}
        search={{ ...place, state: links.state }}
        icon={KeyRound}
        text={exposedSecretsFigure(block.secrets.count, block.secrets.truncated)}
        className="w-auto text-sm"
      />
    ) : null;
  const allLink = <AllLink level={level} clusterName={links.clusterName} onOpenTab={onOpenTab} />;

  const { summary } = block;
  if (shape === "line") {
    return (
      <Frame level={level}>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Summary level={level} summary={summary} inline secrets={secrets} />
          {allLink}
        </div>
      </Frame>
    );
  }

  const tools =
    block.level === "runtime" ? DEFECTDOJO_LEVEL_SCAN_TYPES.runtime : block.groups.map((group) => group.tool);
  return (
    <Frame level={level} tool={tools.length === 1 ? tools[0] : undefined}>
      <div className="grid gap-4 @3xl:grid-cols-[16rem_minmax(0,1fr)] @3xl:gap-6">
        <Summary level={level} summary={summary} inline={false} secrets={secrets} />
        <div className="@container min-w-0 space-y-3">
          <Rows block={block} links={links} />
          {allLink}
        </div>
      </div>
    </Frame>
  );
}

/** Rows fill two columns on a wide list, row by row; two tools stand side by side instead, one column each. */
const TWO_COLUMNS = "@[106rem]:grid-cols-2 @[106rem]:gap-x-8";

/** A link of a row is as high as its text, not as high as a table cell link. */
const ROW_LINKS = "[&_[data-slot=cell-link]]:h-auto";

function Rows({ block, links }: { block: ScanLevelBlock | RuntimeBlock; links: LinkContext }) {
  if (block.level === "runtime") {
    return (
      <ol aria-label={listName("runtime")} className={cn("grid grid-cols-1 gap-y-3", TWO_COLUMNS, ROW_LINKS)}>
        {block.rows.map((entry) => (
          <NamespaceRankedRow
            key={`${entry.row.cluster}/${entry.row.namespace}`}
            entry={entry}
            scale={block.scale}
            links={links}
          />
        ))}
      </ol>
    );
  }

  const { level, groups, scale } = block;
  const rowsOf = (group: ToolGroup, className: string, name?: string) => (
    <ol aria-label={name} className={className}>
      {group.rows.map((row) => (
        <ProjectRankedRow key={row.entry.name} level={level} tool={group.tool} row={row} scale={scale} links={links} />
      ))}
    </ol>
  );

  if (groups.length === 1) {
    return rowsOf(groups[0], cn("grid grid-cols-1 gap-y-3", TWO_COLUMNS), listName(level));
  }
  return (
    <ul aria-label={listName(level)} className={cn("grid grid-cols-1 gap-4", TWO_COLUMNS)}>
      {groups.map((group) => (
        <li key={group.tool} className="min-w-0">
          <div role="group" aria-label={subGroupName(level, group.tool)} className="space-y-2">
            <h4 className="text-xs font-semibold">{group.tool}</h4>
            {rowsOf(group, "grid grid-cols-1 gap-y-3")}
          </div>
        </li>
      ))}
    </ul>
  );
}
