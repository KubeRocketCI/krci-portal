import React from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  DEFECTDOJO_MAX_PAGE_SIZE,
  type CodebaseFindingsInput,
  type ScanFinding,
  type ScanRef,
} from "@my-project/shared";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/core/components/ui/collapsible";
import { LoadingSpinner } from "@/core/components/ui/LoadingSpinner";
import { DefectDojoLink } from "@/modules/platform/security/components/defectdojo/DefectDojoLink";
import { DEFECTDOJO_STATE_TEXT } from "@/modules/platform/security/components/defectdojo/constants";
import { NoFindingsBadge, UnreachableState } from "@/modules/platform/security/components/defectdojo/StateBlocks";
import { SeverityCountsRow } from "@/modules/platform/security/components/defectdojo/SeverityCountsRow";
import { IdLinks } from "@/modules/platform/security/components/defectdojo/FindingsTable";
import type { VulnerabilityLevel } from "@/modules/platform/security/components/defectdojo/ListLinks";
import { findingName, findingsFailed } from "@/modules/platform/security/components/defectdojo/utils";
import { SeverityBadge } from "@/modules/platform/security/components/shared/SeverityBadge";
import { NO_SCAN_DATA_MESSAGE } from "../../constants";
import { useScanFindings } from "../../hooks/useScanFindings";
import { vulnerabilityLinkLevel } from "../../utils";
import { groupByComponent, groupingNote, type ComponentGroup } from "./utils";

/** The ids of a finding as links to the Vulnerabilities list where `level` is set; otherwise its name as text. */
function FindingName({ finding, level }: { finding: ScanFinding; level: VulnerabilityLevel | undefined }) {
  if (finding.vulnerabilityIds.length > 0 && level) {
    return <IdLinks finding={finding} vulnerabilityLevel={level} plain className="min-w-0 flex-1 break-all" />;
  }
  return <span className="min-w-0 flex-1 break-all">{findingName(finding)}</span>;
}

function ComponentRow({ group, level }: { group: ComponentGroup; level: VulnerabilityLevel | undefined }) {
  const [open, setOpen] = React.useState(false);
  const name = group.version ? `${group.name} ${group.version}` : group.name;

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger
        aria-label={`${open ? "Hide" : "Show"} findings of ${name}`}
        className="hover:bg-input/50 focus-visible:ring-ring flex w-full flex-wrap items-center gap-2 px-2 py-1.5 text-left focus-visible:ring-2 focus-visible:outline-none"
      >
        {open ? (
          <ChevronDown className="size-4 shrink-0" aria-hidden />
        ) : (
          <ChevronRight className="size-4 shrink-0" aria-hidden />
        )}
        {/* In one column a cell spans the card: the name and its figures stay within 40 rem of each other. */}
        <span className="flex max-w-[40rem] min-w-0 flex-1 flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 text-xs break-all">
            <span className="font-medium">{group.name}</span>
            {group.version && <span className="text-muted-foreground"> {group.version}</span>}
          </span>
          <SeverityCountsRow counts={group.counts} label={`Findings of ${name}`} />
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="bg-muted/40 space-y-1 px-8 py-2">
          {group.findings.map((finding) => (
            <li key={finding.url} className="flex items-center gap-2 text-xs">
              <SeverityBadge severity={finding.severity} />
              <FindingName finding={finding} level={level} />
              <DefectDojoLink href={finding.url} label={`Finding ${finding.title}`} />
            </li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

export interface ComponentGroupsProps {
  codebase: CodebaseFindingsInput;
  scan: ScanRef;
  /** What is grouped, for accessible names: "Built image", "Running in demo / dev". */
  label: string;
}

/** Mounts, and so reads the findings, only when the group opens. It sits inside the border of its bar. */
function ComponentGroupList({ codebase, scan, label }: ComponentGroupsProps) {
  const query = useScanFindings({
    ...codebase,
    scan,
    showTriaged: false,
    page: 0,
    pageSize: DEFECTDOJO_MAX_PAGE_SIZE,
  });
  const result = query.data;

  if (findingsFailed(query)) {
    return (
      <div className="p-3">
        <UnreachableState what="Components" onRetry={() => void query.refetch()} isRetrying={query.isFetching} />
      </div>
    );
  }
  if (result === undefined) {
    return (
      <div className="flex justify-center p-4">
        <LoadingSpinner size={20} />
      </div>
    );
  }
  if (result.state === "noScanData") {
    return <p className="text-muted-foreground p-3 text-sm">{NO_SCAN_DATA_MESSAGE}</p>;
  }
  if (result.state !== "data") {
    return null;
  }
  if (result.total === 0) {
    return (
      <div className="text-muted-foreground flex items-center gap-2 p-3 text-sm">
        <NoFindingsBadge label={DEFECTDOJO_STATE_TEXT.clean} />
        No active findings.
      </div>
    );
  }

  const note = groupingNote(result.total);
  const groups = groupByComponent(result.findings);
  const level = vulnerabilityLinkLevel(scan);

  return (
    <>
      <ul
        aria-label={`Components with findings, ${label}`}
        className="-mr-px -mb-px grid grid-cols-[repeat(auto-fill,minmax(min(100%,32rem),1fr))] items-start"
      >
        {groups.map((group) => (
          <li key={group.key} className="border-r border-b">
            <ComponentRow group={group} level={level} />
          </li>
        ))}
      </ul>
      {note && <p className="text-muted-foreground border-t px-3 py-2 text-xs">{note}</p>}
    </>
  );
}

/**
 * The components of a scan behind one bar as wide as its card: closed, the bar; open, the list inside the same border,
 * in as many columns as fit, and an opened component grows its own cell and moves no neighbour (`items-start`).
 */
export function ComponentGroups({ codebase, scan, label }: ComponentGroupsProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="overflow-hidden rounded border">
      <CollapsibleTrigger
        aria-label={`${open ? "Hide" : "Show"} components of ${label}`}
        className="hover:bg-input/50 focus-visible:ring-ring flex h-7 w-full items-center gap-1 rounded px-2 text-left text-xs focus-visible:ring-2 focus-visible:outline-none"
      >
        {open ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
        {open ? "Hide components" : "Show components"}
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t">
        <ComponentGroupList codebase={codebase} scan={scan} label={label} />
      </CollapsibleContent>
    </Collapsible>
  );
}
