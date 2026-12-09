import type { ReactNode } from "react";
import type { DefectDojoFindingState, DefectDojoLevel, FindingsSummaryPart } from "@my-project/shared";
import { PartStatus } from "@/modules/platform/security/components/defectdojo/SeverityTiles/PartStatus";
import { SeverityTiles, SummaryBlock } from "@/modules/platform/security/components/defectdojo/SeverityTiles";
import {
  blockFigures,
  isBlockDimmed,
  nextSelection,
  pressedSeverityOf,
  summaryCaption,
  type TileSelection,
} from "@/modules/platform/security/components/defectdojo/SeverityTiles/tiles";
import { scannerOfPart } from "../../utils/selection";

export interface SummaryBlocksProps {
  parts: FindingsSummaryPart[];
  level: DefectDojoLevel;
  /** The state the scope was counted in. */
  findingState: DefectDojoFindingState;
  selection: TileSelection;
  onSelect: (selection: TileSelection) => void;
  /** Two blocks draw tiles: a press sets the scan too. */
  scoped: boolean;
  /** The Search has text: the figures keep the scope, and the caption says so. */
  searching: boolean;
  /** At the right end of the first caption row. */
  action?: ReactNode;
}

/** One block per scan of the level, never added; a scan with no tiles shows its state in their place. */
export function SummaryBlocks({
  parts,
  level,
  findingState,
  selection,
  onSelect,
  scoped,
  searching,
  action,
}: SummaryBlocksProps) {
  return (
    <div className="space-y-4">
      {parts.map((part, index) => {
        const scanner = scoped && part.state === "data" ? scannerOfPart(part) : undefined;
        const dimmed = scoped && isBlockDimmed(selection, scanner);
        const pressed = pressedSeverityOf(selection, scanner);

        return (
          <SummaryBlock
            key={part.scanType}
            caption={summaryCaption(level, part.scanType, searching)}
            action={index === 0 ? action : undefined}
          >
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
      })}
      {scoped && selection.severity === undefined && selection.scanner === undefined && (
        <p className="text-muted-foreground text-xs">The list holds the findings of both scans.</p>
      )}
    </div>
  );
}
