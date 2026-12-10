import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/core/components/ui/button";
import { LoadingSpinner } from "@/core/components/ui/LoadingSpinner";
import { FailedLine } from "@/modules/platform/security/components/defectdojo/StateBlocks";
import type { useCodebaseBranchFindings } from "../../hooks/useCodebaseBranchFindings";

export interface OtherBranchesProps {
  /** "Code", "Image": the end of the button's name, which tells the two disclosures apart. */
  levelLabel: string;
  /** The other branches of the project, of every page. */
  count: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branchesQuery: ReturnType<typeof useCodebaseBranchFindings>;
  /** The id of the table whose rows the branches join. */
  controls: string;
}

const otherBranchesText = (count: number) => (count === 1 ? "1 other branch" : `${count} other branches`);

/**
 * The disclosure of the other branches of a level, under its table: open, it loads them a page at a time and the table
 * shows their rows; "Show more branches" loads the next page while branches remain. A failed page keeps the rows
 * loaded before it.
 */
export function OtherBranches({ levelLabel, count, open, onOpenChange, branchesQuery, controls }: OtherBranchesProps) {
  const failed = branchesQuery.isFetchNextPageError || (branchesQuery.isError && branchesQuery.data === undefined);
  const retry = () => void (branchesQuery.data === undefined ? branchesQuery.refetch() : branchesQuery.fetchNextPage());

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Button
        type="button"
        variant="link"
        size="xs"
        aria-expanded={open}
        aria-controls={controls}
        aria-label={`${otherBranchesText(count)} of the ${levelLabel} scans`}
        onClick={() => onOpenChange(!open)}
        className="px-0 has-[>svg]:px-0"
      >
        {open ? <ChevronDown aria-hidden /> : <ChevronRight aria-hidden />}
        {otherBranchesText(count)}
      </Button>
      {open && branchesQuery.isFetching && !failed && <LoadingSpinner size={16} />}
      {open && failed && (
        <FailedLine reason="Other branches cannot be loaded." onRetry={retry} isRetrying={branchesQuery.isFetching} />
      )}
      {open && branchesQuery.hasNextPage && !failed && (
        <Button
          type="button"
          variant="link"
          size="xs"
          onClick={() => void branchesQuery.fetchNextPage()}
          disabled={branchesQuery.isFetchingNextPage}
          className="px-0"
        >
          Show more branches
        </Button>
      )}
    </div>
  );
}
