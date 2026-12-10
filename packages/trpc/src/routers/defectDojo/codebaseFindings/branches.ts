import {
  CODEBASE_BRANCH_PAGE_SIZE,
  type CodebaseBranchFindings,
  type CodebaseBranchFindingsInput,
} from "@my-project/shared";
import { outageOf } from "../../../clients/defectDojo/index.js";
import { countTests, readBranchScans, toCodebaseScans } from "./compose.js";
import { otherBranchesOf, type CodebaseBranchFacts } from "./facts.js";
import type { CodebaseFindingsSource } from "./source.js";

/**
 * One page of the other branches of a codebase: `CODEBASE_BRANCH_PAGE_SIZE` branches by name, each with its scans of
 * the level, counted as the default branch's are (`countTest`). A page past the last branch costs nothing; any failed
 * read makes the page unreachable or not configured.
 */
export async function composeCodebaseBranchFindings(
  source: CodebaseFindingsSource,
  facts: CodebaseBranchFacts,
  { level, page }: Pick<CodebaseBranchFindingsInput, "level" | "page">
): Promise<CodebaseBranchFindings> {
  const others = otherBranchesOf(facts);
  const start = page * CODEBASE_BRANCH_PAGE_SIZE;
  const end = start + CODEBASE_BRANCH_PAGE_SIZE;
  const branches = others.slice(start, end);
  const hasMore = others.length > end;
  if (branches.length === 0) {
    return { state: "data", branches: [], hasMore };
  }

  try {
    const scans = (await readBranchScans(source, facts, branches)).filter((scan) => scan.ref.level === level);
    const counted = toCodebaseScans(scans, await countTests(source, scans));

    return {
      state: "data",
      branches: branches.map((branch) => ({ branch, scans: counted.filter((scan) => scan.ref.branch === branch) })),
      hasMore,
    };
  } catch (error) {
    return outageOf(error);
  }
}
