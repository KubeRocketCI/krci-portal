import type { Tab, TourHighlight } from "@/core/providers/Tabs/components/Tabs/types";

export interface TabBarProps {
  tabs: Tab[];
  activeIndex: number;
  /** Called after the tab's own `onClick`. */
  onChange: (index: number) => void;
  /** Shared with the owner's `TabPanel`s. Unset: an id of the bar's own and no `aria-controls`. */
  idPrefix?: string;
  /** One panel for every tab. */
  panelId?: string;
  "aria-label"?: string;
  dataTour?: string;
  tourHighlight?: TourHighlight;
}
