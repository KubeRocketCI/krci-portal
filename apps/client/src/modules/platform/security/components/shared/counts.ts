import { DEFECTDOJO_SEVERITIES, type DefectDojoSeverity, type SeverityCounts } from "@my-project/shared";
import { formatCount } from "@/core/utils/format/count";

/** For an accessible name: its digits are plain, as the chips print them, so the name holds the chip text. */
export function describeCounts(counts: Readonly<SeverityCounts>): string {
  return DEFECTDOJO_SEVERITIES.map((severity) => `${severity} ${counts[severity]}`).join(", ");
}

/** For a tooltip line, which no accessible name has to match: its digits are grouped. */
export function describeCountsLine(
  counts: Readonly<SeverityCounts>,
  only: readonly DefectDojoSeverity[] = DEFECTDOJO_SEVERITIES
): string {
  return only
    .filter((severity) => counts[severity] > 0)
    .map((severity) => `${severity} ${formatCount(counts[severity])}`)
    .join(" · ");
}
