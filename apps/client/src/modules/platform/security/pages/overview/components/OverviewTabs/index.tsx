import type { DefectDojoFindingState, DefectDojoLevel, DefectDojoSeverity } from "@my-project/shared";
import { Link } from "@tanstack/react-router";
import { Tabs } from "@/core/providers/Tabs/components/Tabs";
import type { Tab } from "@/core/providers/Tabs/components/Tabs/types";
import {
  LEVEL_META,
  RUNTIME_WITHOUT_MITIGATED_NOTE,
} from "@/modules/platform/security/components/defectdojo/constants";
import { requestSeverity } from "@/modules/platform/security/components/defectdojo/FindingFilter/utils";
import { NoScanDataState } from "@/modules/platform/security/components/defectdojo/StateBlocks";
import { PATH_VULNERABILITIES_FULL } from "@/modules/platform/security/pages/vulnerabilities/route";
import type { OverviewModel } from "../../hooks/useOverviewModel";
import type { OverviewTab } from "../../route";
import { PART_NAME, RUNTIME_TRIAGED_NOTE, noScanSubject } from "../../utils/copy";
import { NamespacesTab } from "../NamespacesTab";
import { Note } from "../Note";
import { PartLoading } from "../PartState";
import { ProjectsTab } from "../ProjectsTab";

/** The Namespaces tab under a state the Runtime part is not asked for. */
function RuntimeUnasked({
  state,
  clusterName,
  filters,
}: {
  state: Exclude<DefectDojoFindingState, "active">;
  clusterName: string;
  /** The place and the severity picked in the bar. */
  filters: { cluster?: string[]; namespace?: string; severity?: DefectDojoSeverity };
}) {
  if (state === "mitigated") {
    return <Note>{RUNTIME_WITHOUT_MITIGATED_NOTE}</Note>;
  }
  return (
    <p className="text-muted-foreground text-sm">
      {RUNTIME_TRIAGED_NOTE.START}{" "}
      <Link
        to={PATH_VULNERABILITIES_FULL}
        params={{ clusterName }}
        search={{ level: "runtime", state, ...filters }}
        className="text-primary underline underline-offset-4"
      >
        {RUNTIME_TRIAGED_NOTE.LINK}
      </Link>
      .
    </p>
  );
}

/** One level names its own findings; Code and Image together are the findings of the part. */
function NoScanData({ levels }: { levels: readonly DefectDojoLevel[] }) {
  const [level] = levels;
  return (
    <NoScanDataState
      producer={LEVEL_META[level].producer}
      what={levels.length === 1 ? LEVEL_META[level].findings : PART_NAME.codebases}
      subject={noScanSubject(level)}
    />
  );
}

export interface OverviewTabsProps {
  model: OverviewModel;
  tab: OverviewTab | undefined;
  onTabChange: (tab: OverviewTab) => void;
}

/** The tabs of the parts in view; the tab of a part that failed is not drawn, its block shows the failure. */
export function OverviewTabs({ model, tab, onTabChange }: OverviewTabsProps) {
  const { values, levels, triaged, links, place, status, runtimeView, projectsView } = model;

  const namespacesPanel = () => {
    if (values.state !== "active") {
      const filters = { ...place, severity: requestSeverity(values) };
      return <RuntimeUnasked state={values.state} clusterName={links.clusterName} filters={filters} />;
    }
    if (status.runtime === "loading") return <PartLoading />;
    return runtimeView ? (
      <NamespacesTab entries={runtimeView.tabEntries} links={links} />
    ) : (
      <NoScanData levels={["runtime"]} />
    );
  };
  const projectsPanel = () => {
    if (status.codebases === "loading") return <PartLoading />;
    return projectsView ? (
      <ProjectsTab entries={projectsView.tabEntries} levels={levels.scanLevels} links={links} triaged={triaged} />
    ) : (
      <NoScanData levels={levels.scanLevels} />
    );
  };

  const tabs: (Tab & { id: OverviewTab })[] = [
    ...(levels.runtime && status.runtime !== "failed"
      ? [{ id: "namespaces" as const, label: "Namespaces", component: namespacesPanel() }]
      : []),
    ...(levels.scanLevels.length > 0 && status.codebases !== "failed"
      ? [{ id: "codebases" as const, label: "Projects", component: projectsPanel() }]
      : []),
  ];
  if (tabs.length === 0) {
    return null;
  }

  return (
    <Tabs
      tabs={tabs}
      activeTabIdx={Math.max(
        0,
        tabs.findIndex((candidate) => candidate.id === tab)
      )}
      handleChangeTab={(_event, index) => onTabChange(tabs[index].id)}
    />
  );
}
