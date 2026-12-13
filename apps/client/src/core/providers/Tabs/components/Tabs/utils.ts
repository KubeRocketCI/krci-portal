export interface TabElementIds {
  tabId: string;
  panelId: string;
}

export function getTabElementIds(idPrefix: string, index: number): TabElementIds {
  return { tabId: `${idPrefix}-tab-${index}`, panelId: `${idPrefix}-panel-${index}` };
}
