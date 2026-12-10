import type { ReactNode } from "react";
import type {
  DefectDojoFindingState,
  DefectDojoImageScanner,
  DefectDojoLevel,
  FindingsSummaryPart,
} from "@my-project/shared";
import { SeverityTiles, SummaryBlock } from ".";
import { PartStatus } from "./PartStatus";
import {
  blockFigures,
  isBlockDimmed,
  nextSelection,
  pressedSeverityOf,
  summaryCaption,
  type TileSelection,
} from "./tiles";

export interface PartBlockProps {
  part: FindingsSummaryPart;
  level: DefectDojoLevel;
  /** The state the scope was counted in. */
  findingState: DefectDojoFindingState;
  selection: TileSelection;
  onSelect: (selection: TileSelection) => void;
  /** The scan of the part where a press also selects it: Image with two blocks that draw tiles. */
  scanner?: DefectDojoImageScanner;
  /** Two blocks draw tiles: a press sets the scan too. */
  scoped?: boolean;
  /** The Search has text: the figures keep the scope, and the caption says so. */
  searching?: boolean;
  /** At the right end of the caption row. */
  action?: ReactNode;
}

/** The block of one scan: its caption and, under it, the tiles, or the state that stands for them. */
export function PartBlock({
  part,
  level,
  findingState,
  selection,
  onSelect,
  scanner,
  scoped = false,
  searching = false,
  action,
}: PartBlockProps) {
  const dimmed = scoped && isBlockDimmed(selection, scanner);
  const pressed = pressedSeverityOf(selection, scanner);

  return (
    <SummaryBlock caption={summaryCaption(level, part.scanType, searching)} action={action}>
      {(captionId) =>
        part.state === "data" ? (
          <SeverityTiles
            captionId={captionId}
            figures={blockFigures(part, { pressed, scoped })}
            findingState={findingState}
            pressed={pressed}
            dimmed={dimmed}
            onPress={(severity) => onSelect(nextSelection(selection, severity, scanner))}
            onShowAll={() => onSelect({})}
          />
        ) : (
          <PartStatus part={part} findingState={findingState} />
        )
      }
    </SummaryBlock>
  );
}
