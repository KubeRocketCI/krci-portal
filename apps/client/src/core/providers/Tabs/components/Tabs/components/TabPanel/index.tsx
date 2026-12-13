import { Activity } from "react";
import { cn } from "@/core/utils/classname";
import type { Tab } from "../../types";
import type { TabElementIds } from "../../utils";

interface TabPanelProps {
  tab: Tab;
  ids: TabElementIds;
  isActive: boolean;
  isVisited: boolean;
  className: string;
}

export function TabPanel({ tab, ids, isActive, isVisited, className }: TabPanelProps) {
  const panelProps = { role: "tabpanel", id: ids.panelId, "aria-labelledby": ids.tabId };

  if (!isVisited) {
    // Keeps the `aria-controls` of an unvisited tab valid; no `className`, so no display class overrides `hidden`.
    return <div {...panelProps} hidden />;
  }

  if (tab.persistent) {
    return (
      <div {...panelProps} className={cn(className, !isActive && "hidden")}>
        {tab.component}
      </div>
    );
  }

  return (
    <Activity mode={isActive ? "visible" : "hidden"}>
      <div {...panelProps} className={className}>
        {tab.component}
      </div>
    </Activity>
  );
}
