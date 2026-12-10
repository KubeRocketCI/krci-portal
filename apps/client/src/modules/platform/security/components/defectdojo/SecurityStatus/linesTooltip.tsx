import type { ReactNode } from "react";
import { StatusTooltipContent } from "./StatusTooltipContent";
import type { TipLine } from "./types";

export function linesTooltip(lines: readonly TipLine[]): ReactNode {
  return lines.length > 0 ? <StatusTooltipContent lines={lines} /> : false;
}
