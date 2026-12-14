import { codebaseBranchLabels } from "../../labels.js";

/**
 * The operator writes the label from `spec.codebaseName` when it reconciles; until then, the label can be missing or
 * name another Project.
 */
export function getBranchProject(branch: {
  metadata?: { labels?: Record<string, string> };
  spec?: { codebaseName?: string };
}): string | null {
  const project = branch.spec?.codebaseName;
  return project !== undefined && branch.metadata?.labels?.[codebaseBranchLabels.codebase] === project ? project : null;
}
