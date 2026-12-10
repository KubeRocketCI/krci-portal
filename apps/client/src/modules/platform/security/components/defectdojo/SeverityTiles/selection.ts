import { ALL, type FindingFilterValues } from "../FindingFilter/types";
import { requestSeverity } from "../FindingFilter/utils";
import type { TileSelection } from "./tiles";

export function selectionOfValues({
  severity,
  scanner,
}: Pick<FindingFilterValues, "severity" | "scanner">): TileSelection {
  return { severity: requestSeverity({ severity }), scanner: scanner || undefined };
}

export function valuesOfSelection({
  severity,
  scanner,
}: TileSelection): Pick<FindingFilterValues, "severity" | "scanner"> {
  return { severity: severity ?? ALL, scanner: scanner ?? "" };
}
