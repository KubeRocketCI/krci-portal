import { Badge } from "@/core/components/ui/badge";
import { Tooltip } from "@/core/components/ui/tooltip";
import { checkIsStaleBranch } from "@my-project/shared";
import { getStaleBranchMessage } from "../../utils";
import { StaleBadgeProps } from "./types";

export function StaleBadge({ codebase, codebaseBranch }: StaleBadgeProps) {
  if (!checkIsStaleBranch(codebase, codebaseBranch)) {
    return null;
  }

  return (
    <Tooltip title={getStaleBranchMessage(codebaseBranch)}>
      <Badge variant="warning" className="h-5 text-xs">
        Stale
      </Badge>
    </Tooltip>
  );
}
