import { useInfiniteQuery } from "@tanstack/react-query";
import type { CodebaseBranchFindings, CodebaseBranchFindingsInput } from "@my-project/shared";
import { useTRPCClient } from "@/core/providers/trpc";

type CodebaseBranchesInput = Omit<CodebaseBranchFindingsInput, "page">;

export type BranchPage = Extract<CodebaseBranchFindings, { state: "data" }>;

/** The pages belong to the list of other branches they were cut from: a new list reads them again from the first. */
export const codebaseBranchFindingsKey = (input: CodebaseBranchesInput, otherBranches: readonly string[]) =>
  ["defectDojo", "getCodebaseBranchFindings", input, otherBranches] as const;

/**
 * The other branches of a level, `CODEBASE_BRANCH_PAGE_SIZE` a page, read only while `enabled`: the disclosure is open.
 * A page costs a request per scan, so a page once read is not read again, on a remount or when the disclosure opens
 * again, until the cache drops it; a failed page is an error of that page alone, read again by `fetchNextPage`.
 */
export function useCodebaseBranchFindings(
  input: CodebaseBranchesInput,
  otherBranches: readonly string[],
  enabled: boolean
) {
  const trpc = useTRPCClient();

  return useInfiniteQuery({
    queryKey: codebaseBranchFindingsKey(input, otherBranches),
    queryFn: async ({ pageParam }): Promise<BranchPage> => {
      const answer = await trpc.defectDojo.getCodebaseBranchFindings.query({ ...input, page: pageParam });
      if (answer.state !== "data") {
        throw new Error(`The page of other branches answered ${answer.state}`);
      }
      return answer;
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage, _pages, lastPageParam) => (lastPage.hasMore ? lastPageParam + 1 : undefined),
    enabled,
    staleTime: Infinity,
  });
}
