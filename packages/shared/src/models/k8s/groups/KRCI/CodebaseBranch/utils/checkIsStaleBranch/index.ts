import { Codebase } from "../../../Codebase/types.js";
import { codebaseBranchLabels } from "../../labels.js";
import { CodebaseBranch } from "../../types.js";
import { checkIsDefaultBranch } from "../checkIsDefaultBranch/index.js";
import { getStaleCondition } from "../getStaleCondition/index.js";

/**
 * The codebase operator does not check the default Branch.
 * It writes the condition before the label: a label can stay after the condition goes False.
 */
export const checkIsStaleBranch = (codebase: Codebase, codebaseBranch: CodebaseBranch): boolean => {
  if (checkIsDefaultBranch(codebase, codebaseBranch)) {
    return false;
  }

  const staleCondition = getStaleCondition(codebaseBranch);

  if (staleCondition !== undefined) {
    return staleCondition.status === "True";
  }

  return codebaseBranch.metadata.labels?.[codebaseBranchLabels.stale] === "true";
};
