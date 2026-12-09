import { imageScannerSchema, type DefectDojoImageScanner, type FindingsSummaryPart } from "@my-project/shared";
import { ALL, type FindingFilterValues } from "@/modules/platform/security/components/defectdojo/FindingFilter/types";
import { requestSeverity } from "@/modules/platform/security/components/defectdojo/FindingFilter/utils";
import type { TileSelection } from "@/modules/platform/security/components/defectdojo/SeverityTiles/tiles";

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

/** The scan of a part at the Image level, the one its tiles narrow the list to; none at the other levels. */
export function scannerOfPart({ scanType }: Pick<FindingsSummaryPart, "scanType">): DefectDojoImageScanner | undefined {
  return imageScannerSchema.safeParse(scanType).data;
}
