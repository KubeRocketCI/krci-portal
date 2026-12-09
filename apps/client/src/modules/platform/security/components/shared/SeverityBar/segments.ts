import {
  ATTENTION_SEVERITIES,
  BAR_VERDICTS,
  DEFECTDOJO_SEVERITIES,
  type DefectDojoSeverity,
  type SeverityCounts,
  type VerdictBucket,
} from "@my-project/shared";
import { getSeverityFillClasses } from "../../../constants/severity";
import type { ChipLinkTarget } from "../chipLink";
import type { ProgressSegment } from "../StackedProgressBar";
import { LABEL_FLOOR_PX } from "../StackedProgressBar/layout";

const ATTENTION = new Set<DefectDojoSeverity>(ATTENTION_SEVERITIES);

export interface SeveritySegmentsOptions {
  /** The severities to draw, in this order: `["Critical", "High"]` for the attention bar of a ranked row. */
  only?: readonly DefectDojoSeverity[];
  /** Where the block of a severity leads; a part at 0 never links. */
  linkFor?: (severity: DefectDojoSeverity) => ChipLinkTarget | undefined;
}

/** The parts of a severity bar in the order of `only`: the token fill and label color of each severity. */
export function severitySegments(
  counts: Readonly<SeverityCounts>,
  { only = DEFECTDOJO_SEVERITIES, linkFor }: SeveritySegmentsOptions = {}
): ProgressSegment[] {
  return only.map((severity) => {
    const { fill, onFill } = getSeverityFillClasses(severity);
    return {
      label: severity,
      value: counts[severity],
      fillClassName: fill,
      labelClassName: onFill,
      link: counts[severity] > 0 ? linkFor?.(severity) : undefined,
      minWidth: ATTENTION.has(severity) ? LABEL_FLOOR_PX : undefined,
    };
  });
}

const severitySwatches = Object.fromEntries(
  DEFECTDOJO_SEVERITIES.map((severity) => [severity, getSeverityFillClasses(severity).fill])
) as Record<DefectDojoSeverity, string>;

/**
 * The swatch of each verdict in a legend. Clean has no green fill (beside High it fails the color-vision check): the
 * border color, outlined. No scan data is an unfilled dashed track, Not running a solid outline.
 */
export const VERDICT_SWATCH_CLASS: Record<VerdictBucket, string> = {
  ...severitySwatches,
  Clean: "bg-border border border-muted-foreground",
  "No scan data": "border border-dashed border-muted-foreground/60 bg-transparent",
  "Not running": "border border-muted-foreground bg-transparent",
};

/** `counts`: the entities of a list per verdict, projects or namespaces. */
export function verdictSegments(counts: Readonly<Record<VerdictBucket, number>>): ProgressSegment[] {
  return BAR_VERDICTS.map((verdict) => ({
    label: verdict,
    value: counts[verdict],
    fillClassName: verdict === "Clean" ? "bg-border" : severitySwatches[verdict],
  }));
}
