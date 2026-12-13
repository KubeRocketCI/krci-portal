import { Codebase } from "../../../Codebase/types.js";
import { codebaseBranchStatus } from "../../constants.js";
import { CodebaseBranch } from "../../types.js";
import { checkIsStaleBranch } from "../checkIsStaleBranch/index.js";

export type BranchBuildBlock = "notReady" | "stale";

/** `undefined`: a build of the Branch can start. */
export const getBranchBuildBlock = (
  codebase: Codebase,
  codebaseBranch: CodebaseBranch
): BranchBuildBlock | undefined => {
  if (codebaseBranch.status?.status !== codebaseBranchStatus.created) {
    return "notReady";
  }

  return checkIsStaleBranch(codebase, codebaseBranch) ? "stale" : undefined;
};
