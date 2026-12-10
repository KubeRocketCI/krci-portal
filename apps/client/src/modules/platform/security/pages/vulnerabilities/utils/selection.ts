import { imageScannerSchema, type DefectDojoImageScanner, type FindingsSummaryPart } from "@my-project/shared";

/** The scan of a part at the Image level, the one its tiles narrow the list to; none at the other levels. */
export function scannerOfPart({ scanType }: Pick<FindingsSummaryPart, "scanType">): DefectDojoImageScanner | undefined {
  return imageScannerSchema.safeParse(scanType).data;
}
