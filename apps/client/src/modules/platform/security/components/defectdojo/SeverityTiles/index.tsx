import { useId, useRef, type ReactNode } from "react";
import { ATTENTION_SEVERITIES, type DefectDojoFindingState, type DefectDojoSeverity } from "@my-project/shared";
import { Button } from "@/core/components/ui/button";
import { Skeleton } from "@/core/components/ui/skeleton";
import { cn } from "@/core/utils/classname";
import { getSeverityFillClasses } from "@/modules/platform/security/constants/severity";
import { formatFigure, totalLabel, type BlockFigures, type TileFigure } from "./tiles";

/** The severities that do not ask for action are counted, but their figures are quiet. */
const ATTENTION = new Set<DefectDojoSeverity>(ATTENTION_SEVERITIES);

const TILE_CLASS = "flex flex-col gap-1 rounded-lg border p-3 text-left";

/**
 * Six columns, the most a block draws (the total and five severities), each up to 32rem, so every block of a page has
 * the same tile width whatever its number of tiles. Under 52rem, the width of six 8rem columns and their gaps, the
 * tiles take three to a row, each up to 16rem. The width is the block's, not the window's: the page keeps its own margins.
 */
const TILE_GRID_CLASS =
  "grid grid-cols-[repeat(3,minmax(0,16rem))] gap-3 @[52rem]:grid-cols-[repeat(6,minmax(0,32rem))]";

function SeverityLabel({ severity }: { severity: DefectDojoSeverity }) {
  return (
    <span className="text-muted-foreground flex items-center gap-2 text-xs">
      <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", getSeverityFillClasses(severity).fill)} />
      {severity}
    </span>
  );
}

function Figure({ text, quiet = false }: { text: string; quiet?: boolean }) {
  return <span className={cn("text-2xl leading-tight font-semibold", quiet && "text-muted-foreground")}>{text}</span>;
}

interface SeverityTileProps {
  figure: TileFigure;
  pressed: boolean;
  /** The tile sits in the block of the scan that is not selected: its figure is quiet. */
  dimmed: boolean;
  onPress: () => void;
}

/** A toggle: its name is its text, "Critical 34". */
function SeverityTile({ figure, pressed, dimmed, onPress }: SeverityTileProps) {
  // A pressed severity with nothing to count keeps its tile, muted, so the filter can be seen and cleared.
  const quiet = figure.count ? !pressed && (dimmed || !ATTENTION.has(figure.severity)) : true;

  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onPress}
      className={cn(
        TILE_CLASS,
        "bg-card hover:bg-accent/50 focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none",
        pressed && "border-foreground ring-foreground ring-1"
      )}
    >
      <SeverityLabel severity={figure.severity} /> <Figure text={formatFigure(figure)} quiet={quiet} />
    </button>
  );
}

export interface SeverityTilesProps {
  captionId: string;
  figures: BlockFigures;
  findingState: DefectDojoFindingState;
  pressed?: DefectDojoSeverity;
  /** The block of the scan that is not selected. */
  dimmed?: boolean;
  onPress: (severity: DefectDojoSeverity) => void;
  /** Clears the selection: "Show all severities" beside the total, and a press on the pressed tile. */
  onShowAll: () => void;
}

/**
 * The tiles of one block: the total, then a toggle per severity that has findings. Exactly one severity with findings
 * and none pressed is one static tile, which the total would repeat.
 */
export function SeverityTiles({
  captionId,
  figures,
  findingState,
  pressed,
  dimmed = false,
  onPress,
  onShowAll,
}: SeverityTilesProps) {
  const [only] = figures.tiles;
  const groupRef = useRef<HTMLDivElement>(null);
  // The press that clears the selection removes the control it was made on: focus moves to the block, which names itself.
  const clearSelection = () => {
    groupRef.current?.focus();
    onShowAll();
  };

  return (
    <div
      ref={groupRef}
      role="group"
      aria-labelledby={captionId}
      tabIndex={-1}
      className={cn(
        TILE_GRID_CLASS,
        "focus-visible:ring-ring rounded-lg focus-visible:ring-2 focus-visible:outline-none"
      )}
    >
      {figures.single ? (
        <div className={cn(TILE_CLASS, "bg-card")}>
          <SeverityLabel severity={only.severity} />{" "}
          <Figure text={formatFigure(only)} quiet={!ATTENTION.has(only.severity)} />
        </div>
      ) : (
        <>
          {figures.total && (
            <div className={cn(TILE_CLASS, "bg-muted/60 border-transparent")}>
              <span className="text-muted-foreground text-xs">{totalLabel(figures.total.count, findingState)}</span>
              <Figure text={formatFigure(figures.total)} quiet={dimmed} />
              {pressed !== undefined && (
                <Button variant="link" size="xs" className="h-auto justify-start p-0 text-xs" onClick={clearSelection}>
                  Show all severities
                </Button>
              )}
            </div>
          )}
          {figures.tiles.map((figure) => (
            <SeverityTile
              key={figure.severity}
              figure={figure}
              dimmed={dimmed}
              pressed={figure.severity === pressed}
              onPress={() => (figure.severity === pressed ? clearSelection() : onPress(figure.severity))}
            />
          ))}
        </>
      )}
    </div>
  );
}

export interface SummaryBlockProps {
  caption: string;
  action?: ReactNode;
  children: (captionId: string) => ReactNode;
}

/** One block of a summary: the caption row and, under it, the tiles or the state that stands for them. */
export function SummaryBlock({ caption, action, children }: SummaryBlockProps) {
  const captionId = useId();

  return (
    <div className="@container space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p id={captionId} className="text-muted-foreground text-xs">
          {caption}
        </p>
        {action}
      </div>
      {children(captionId)}
    </div>
  );
}

/** The six tiles of a block that has not answered yet. */
export function TilesSkeleton() {
  return (
    <div role="status" aria-busy="true" className="@container">
      <div className={TILE_GRID_CLASS}>
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} aria-hidden className={cn(TILE_CLASS, "rounded-lg border-transparent")}>
            <span className="invisible text-xs">.</span>
            <span className="invisible text-2xl leading-tight">.</span>
          </Skeleton>
        ))}
      </div>
      <span className="sr-only">Loading...</span>
    </div>
  );
}
