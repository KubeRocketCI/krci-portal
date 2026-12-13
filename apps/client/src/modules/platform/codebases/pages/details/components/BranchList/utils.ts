import { getStaleCondition, type CodebaseBranch } from "@my-project/shared";

export const getStaleBranchMessage = (codebaseBranch: CodebaseBranch): string =>
  getStaleCondition(codebaseBranch)?.message || "Branch was not found in the git repository";
