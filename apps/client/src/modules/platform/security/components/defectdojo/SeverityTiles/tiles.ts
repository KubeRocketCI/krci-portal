import {
  DEFECTDOJO_SEVERITIES,
  type DefectDojoFindingState,
  type DefectDojoImageScanner,
  type DefectDojoLevel,
  type DefectDojoSeverity,
  type FindingsSummaryPart,
} from "@my-project/shared";
import { formatCount } from "@/core/utils/format/count";
import { pluralNoun } from "@/core/utils/format/plural";
import { FINDING_STATE_LABELS, NO_VALUE } from "../constants";
import { levelCaption } from "../copy";
import { uploadDate } from "../utils";

/** What a press on a tile selects: a severity, and at the Image level the scan whose block holds the tile. */
export interface TileSelection {
  severity?: DefectDojoSeverity;
  scanner?: DefectDojoImageScanner;
}

/** A figure of a block. `atLeast`: the list was cut, so the count is a floor and prints "n+". */
export interface Figure {
  count: number;
  atLeast: boolean;
}

export interface TileFigure {
  severity: DefectDojoSeverity;
  /** `null`: nothing was counted for the severity, which is not the same as none. */
  count: number | null;
  atLeast: boolean;
}

export interface BlockFigures {
  /** The Total tile; none when it would add nothing: no finding, or one severity that the total would repeat. */
  total: Figure | null;
  tiles: TileFigure[];
  /** One severity has findings and none is pressed: its tile is a figure, not a button. */
  single: boolean;
}

/**
 * The figures of one block, from the part the summary holds.
 *
 * A severity with no finding has no tile, unless it is pressed. A part that was cut read the most severe rows first: the
 * total and the least severe severity that has a row are floors, and a severity below that one was never counted, so a
 * pressed one prints no figure.
 */
export function blockFigures(
  { counts, total, truncated }: Pick<FindingsSummaryPart, "counts" | "total" | "truncated">,
  { pressed, scoped = false }: { pressed?: DefectDojoSeverity; scoped?: boolean }
): BlockFigures {
  const present = DEFECTDOJO_SEVERITIES.filter((severity) => counts[severity] > 0);
  const cut = truncated ? present.at(-1) : undefined;
  const below = (severity: DefectDojoSeverity) =>
    cut !== undefined && DEFECTDOJO_SEVERITIES.indexOf(severity) > DEFECTDOJO_SEVERITIES.indexOf(cut);

  const tiles = DEFECTDOJO_SEVERITIES.filter((severity) => counts[severity] > 0 || severity === pressed).map(
    (severity): TileFigure => ({
      severity,
      count: counts[severity] === 0 && below(severity) ? null : counts[severity],
      atLeast: severity === cut,
    })
  );

  // Where a press also selects the scan, even the only severity of a block is a way to narrow the list to that scan.
  const single = pressed === undefined && present.length === 1 && !scoped;
  return {
    total: total > 0 && !single ? { count: total, atLeast: truncated } : null,
    tiles,
    single,
  };
}

/** The figure a tile prints: "1,604", "500+" for a floor, a dash where nothing was counted. */
export function formatFigure({ count, atLeast }: { count: number | null; atLeast: boolean }): string {
  if (count === null) {
    return NO_VALUE;
  }
  return atLeast ? `${formatCount(count)}+` : formatCount(count);
}

/** "Active findings", "False positive finding": the label of the total tile. */
export function totalLabel(total: number, state: DefectDojoFindingState): string {
  return `${FINDING_STATE_LABELS[state]} ${pluralNoun(total, "finding")}`;
}

/** `{Level} · {scan name} · {what the figures sum over}`. A search does not narrow them, and the caption says so. */
export function summaryCaption(level: DefectDojoLevel, scanName: string, searching = false): string {
  const covers = level === "runtime" ? "all containers in view" : "all branches of the projects in view";
  return levelCaption(level, scanName, covers, ...(searching ? ["not narrowed by search"] : []));
}

/**
 * Whether the tile of a severity, in the block of a scan, shows the selection. A selection without a scan shows in every
 * block, and a block without a scan shows every selection: the scan stays in the URL after its sibling block is gone.
 */
export function isTilePressed(
  selection: TileSelection,
  severity: DefectDojoSeverity,
  scanner?: DefectDojoImageScanner
): boolean {
  return (
    selection.severity === severity &&
    (selection.scanner === undefined || scanner === undefined || selection.scanner === scanner)
  );
}

/** A press on a pressed tile clears the selection; on another it selects the severity and the scan of its block. */
export function nextSelection(
  selection: TileSelection,
  severity: DefectDojoSeverity,
  scanner?: DefectDojoImageScanner
): TileSelection {
  return isTilePressed(selection, severity, scanner) ? {} : { severity, scanner };
}

/** The block of the scan that was not pressed is dimmed: the list holds the other one. */
export function isBlockDimmed(selection: TileSelection, scanner?: DefectDojoImageScanner): boolean {
  return selection.scanner !== undefined && scanner !== undefined && selection.scanner !== scanner;
}

/** The severity a block shows as pressed: the selection's, unless it belongs to the other scan's block. */
export function pressedSeverityOf(
  selection: TileSelection,
  scanner?: DefectDojoImageScanner
): DefectDojoSeverity | undefined {
  const { severity } = selection;
  return severity !== undefined && isTilePressed(selection, severity, scanner) ? severity : undefined;
}

/** "No active findings in this scope.", and "Last upload DATE." where the scan gave a date to print. */
export function cleanSentence(state: DefectDojoFindingState, lastUpload: string | null): string {
  const date = uploadDate(lastUpload);
  const lastUploadSentence = date ? ` Last upload ${date}.` : "";
  return `No ${FINDING_STATE_LABELS[state].toLowerCase()} findings in this scope.${lastUploadSentence}`;
}
