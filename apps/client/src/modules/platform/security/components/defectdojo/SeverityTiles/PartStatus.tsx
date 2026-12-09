import type { DefectDojoFindingState, FindingsSummaryPart } from "@my-project/shared";
import { NOT_RUNNING_SENTENCE } from "../copy";
import { StatusChip } from "../StateBlocks";
import { cleanSentence } from "./tiles";

export interface PartStatusProps {
  part: Pick<FindingsSummaryPart, "state" | "lastUpload">;
  /** The state the scope was counted in: "No false positive findings in this scope.". */
  findingState: DefectDojoFindingState;
}

/** What stands for the tiles of a scan that has none: a chip, and a sentence where it has something to say. */
export function PartStatus({ part, findingState }: PartStatusProps) {
  switch (part.state) {
    case "clean":
      return (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StatusChip state="clean" />
          <span className="text-muted-foreground">{cleanSentence(findingState, part.lastUpload)}</span>
        </div>
      );
    case "notRunning":
      return (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <StatusChip state="notRunning" />
          <span className="text-muted-foreground">{NOT_RUNNING_SENTENCE}</span>
        </div>
      );
    case "noScanData":
      return <StatusChip state="noScanData" />;
    case "data":
      return null;
  }
}
