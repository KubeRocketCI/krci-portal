import type React from "react";
import { isPlainClick, revealElement } from "@/core/utils/reveal";

/**
 * A plain click brings the table to the top of the window under the fixed header and cancels the hash jump, so the URL
 * keeps no hash; the focus moves to the table, as the jump would move it. A Ctrl-click or Cmd-click is left to the
 * browser, and so is a link whose table is not on the page.
 */
export function revealLevelTable(event: React.MouseEvent<HTMLAnchorElement>, tableId: string): void {
  const table = document.getElementById(tableId);
  if (!isPlainClick(event) || !table) return;
  event.preventDefault();
  revealElement(table, { block: "start", axis: "vertical", mark: false });
  table.focus({ preventScroll: true });
}
