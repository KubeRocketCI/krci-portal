import type { DefectDojoFindingState } from "@my-project/shared";
import { Info } from "lucide-react";
import { Card } from "@/core/components/ui/card";
import { useRevealOnChange } from "@/core/hooks/useRevealOnChange";
import { REVEAL_SCROLL_MARGIN_CLASS } from "@/core/utils/reveal";
import { cn } from "@/core/utils/classname";
import { FindingFilter } from "@/modules/platform/security/components/defectdojo/FindingFilter";
import { OVERVIEW_CONTROLS } from "@/modules/platform/security/components/defectdojo/FindingFilter/constants";
import { NotConfiguredState } from "@/modules/platform/security/components/defectdojo/StateBlocks";
import { useOverviewModel } from "../../hooks/useOverviewModel";
import type { OverviewTab } from "../../route";
import { triagedStateNote } from "../../utils/copy";
import { LevelBlock } from "../LevelBlock";
import { OverviewTabs } from "../OverviewTabs";
import { PartAlerts } from "../PartState";

/** Under a state other than Active the level blocks give way to one line. */
function TriagedStateNote({ state }: { state: Exclude<DefectDojoFindingState, "active"> }) {
  return (
    <p className="bg-card text-muted-foreground flex items-start gap-2 rounded-lg border px-3 py-2 text-sm">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
      {triagedStateNote(state)}
    </p>
  );
}

export interface SecurityOverviewProps {
  /** The tab in the URL. */
  tab: OverviewTab | undefined;
  onTabChange: (tab: OverviewTab) => void;
  /** The installation namespace: its Stages, Codebases and tenant tag. */
  namespace: string;
  /** The portal cluster the links open in. */
  clusterName: string;
}

/**
 * The Findings Overview: the bar, a block per level in view, then the Namespaces and Projects tabs. A part that failed
 * shows its state in place of its blocks, also under a state other than Active; both parts asked, or the places of the
 * bar, failing is one state for the page.
 */
export function SecurityOverview({ tab, onTabChange, namespace, clusterName }: SecurityOverviewProps) {
  const model = useOverviewModel({ namespace, clusterName });
  const { values, levels, triaged, links, parts, status, runtimeView, projectsView } = model;
  // "All projects" and "All namespaces" switch the tabs further down the page: the tabs come into view, marked.
  const { targetRef: tabsRef, request: revealTabs } = useRevealOnChange<OverviewTab | undefined, HTMLDivElement>(tab, {
    block: "nearest",
  });

  if (Object.values(status).includes("notConfigured")) {
    return (
      <Card className="p-4">
        <NotConfiguredState />
      </Card>
    );
  }

  const asked = (["codebases", "runtime"] as const).filter((name) => status[name] !== "unasked");
  const failed = asked.filter((name) => status[name] === "failed");
  if ((asked.length > 1 && failed.length === asked.length) || status.scope === "failed") {
    const names = status.scope === "failed" ? [...failed, "scope" as const] : failed;
    return <PartAlerts parts={names.map((name) => parts[name])} wholePage />;
  }

  return (
    <div className="space-y-4">
      <FindingFilter
        filterControls={OVERVIEW_CONTROLS[values.level]}
        installationNamespace={namespace}
        scope={model.scope}
      />
      {values.state !== "active" && <TriagedStateNote state={values.state} />}

      {levels.scanLevels.length > 0 &&
        (status.codebases === "failed" ? (
          <PartAlerts parts={[parts.codebases]} />
        ) : (
          !triaged &&
          levels.scanLevels.map((level) => (
            <LevelBlock
              key={level}
              level={level}
              loading={status.codebases === "loading"}
              block={projectsView?.blocks.find((block) => block.level === level) ?? null}
              links={links}
              onOpenTab={revealTabs}
            />
          ))
        ))}

      {levels.runtime &&
        (status.runtime === "failed" ? (
          <PartAlerts parts={[parts.runtime]} />
        ) : (
          !triaged && (
            <LevelBlock
              level="runtime"
              loading={status.runtime === "loading"}
              block={runtimeView?.block ?? null}
              links={links}
              place={model.place}
              onOpenTab={revealTabs}
            />
          )
        ))}

      <div ref={tabsRef} className={cn(REVEAL_SCROLL_MARGIN_CLASS, "rounded-md")} data-testid="overview-tabs">
        <OverviewTabs model={model} tab={tab} onTabChange={onTabChange} />
      </div>
    </div>
  );
}
