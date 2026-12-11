import {
  hasFindingFilter,
  type CodebaseScanLevel,
  type ExposedSecretsRequest,
  type PlatformFinding,
  type PlatformFindingsList as PlatformFindingsListData,
  type VulnerabilitiesRequest,
} from "@my-project/shared";
import { EmptyList } from "@/core/components/EmptyList";
import { LoadingSpinner } from "@/core/components/ui/LoadingSpinner";
import { TablePagination } from "@/core/components/ui/table-pagination";
import { cn } from "@/core/utils/classname";
import { LEVEL_META, PLATFORM_LIST_PAGE_SIZES } from "../constants";
import { PROJECT_SUBJECT } from "../copy";
import { FOUND_IN_SHARE, FindingsTable, type FindingColumn } from "../FindingsTable";
import { FoundIn } from "../FoundIn";
import {
  LoadFailedState,
  NoFindingsBadge,
  NoScanDataState,
  NotConfiguredState,
  UnreachableState,
} from "../StateBlocks";
import { findingsFailed } from "../utils";

export interface PlatformFindingsQuery {
  data: PlatformFindingsListData | undefined;
  error: { message: string } | null;
  isError: boolean;
  isFetching: boolean;
  isPlaceholderData: boolean;
  refetch: () => unknown;
}

interface PlatformFindingsListProps {
  query: PlatformFindingsQuery;
  input: VulnerabilitiesRequest | ExposedSecretsRequest;
  columns: CodebaseScanLevel;
  caption: string;
  /** The list in "{name} cannot be loaded.". */
  name: string;
  /** The noun of "The {producer} has not reported {what} for this installation" (or this project). */
  what: string;
  /** The scan under the id of each row, which the table prints when the rows hold two scans. */
  scanTypeOf?: (finding: PlatformFinding) => string | null;
  onPageChange: (page: number) => void;
  onRowsPerPageChange: (rowsPerPage: number) => void;
  clusterName: string;
}

export function PlatformFindingsList({
  query,
  input,
  columns,
  caption,
  name,
  what,
  scanTypeOf,
  onPageChange,
  onRowsPerPageChange,
  clusterName,
}: PlatformFindingsListProps) {
  const result = query.data;
  const retry = () => void query.refetch();

  if (result?.state === "notConfigured") {
    return <NotConfiguredState />;
  }
  if (findingsFailed(query)) {
    return result === undefined ? (
      <LoadFailedState message={query.error?.message ?? ""} onRetry={retry} isRetrying={query.isFetching} />
    ) : (
      <UnreachableState what={name} wholePage onRetry={retry} isRetrying={query.isFetching} />
    );
  }
  if (result === undefined) {
    // As tall as the window: a shorter page would make the browser take a scrolled page to the top when the list
    // of another Level is replaced by its loading state.
    return (
      <div className="flex min-h-screen items-start justify-center p-12">
        <LoadingSpinner />
      </div>
    );
  }
  if (result.state === "noScanData") {
    const subject = input.level !== "runtime" && input.codebase ? PROJECT_SUBJECT : "this installation";
    return <NoScanDataState producer={LEVEL_META[input.level].producer} what={what} subject={subject} />;
  }
  if (result.state !== "data") {
    return null;
  }

  if (result.total === 0) {
    return hasFindingFilter(input) ? (
      <EmptyList isSearch customText="No findings match the filters." />
    ) : (
      <div className="text-muted-foreground flex items-center gap-2 p-3 text-sm">
        <NoFindingsBadge />
        No active findings.
      </div>
    );
  }

  const foundIn: FindingColumn<PlatformFinding> = {
    id: "foundIn",
    header: "Found in",
    // The free width at Code, as wide as the Rule; the rest of the percentages at Image and Runtime.
    share: columns === "code" ? undefined : FOUND_IN_SHARE,
    cellClassName: "text-xs",
    cell: (finding) => <FoundIn place={finding.place} clusterName={clusterName} namespace={input.namespace} />,
  };

  return (
    <div className={cn("space-y-2", query.isPlaceholderData && "opacity-60")} aria-busy={query.isPlaceholderData}>
      {result.truncated && (
        <p className="text-muted-foreground text-xs">
          The list holds the {result.total} most severe findings of this state; DefectDojo has more.
        </p>
      )}
      <FindingsTable
        findings={result.findings}
        level={columns}
        caption={caption}
        extraColumn={foundIn}
        scanTypeOf={scanTypeOf}
      />
      <TablePagination
        totalCount={result.total}
        pageItemCount={result.findings.length}
        page={input.page}
        rowsPerPage={input.pageSize}
        rowsPerPageOptions={PLATFORM_LIST_PAGE_SIZES}
        handleChangePage={(_event, nextPage) => onPageChange(nextPage)}
        handleChangeRowsPerPage={(event) => onRowsPerPageChange(Number(event.target.value))}
      />
    </div>
  );
}
