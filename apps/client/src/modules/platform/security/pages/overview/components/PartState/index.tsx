import { LoadingSpinner } from "@/core/components/ui/LoadingSpinner";
import { LoadFailedState, UnreachableState } from "@/modules/platform/security/components/defectdojo/StateBlocks";
import { PART_NAME } from "../../utils/copy";
import { groupFailures, type Part } from "../../utils/parts";

export interface PartAlertsProps {
  parts: Part[];
  /** The whole page failed: "Security findings cannot be loaded." with no word on the rest of the page. */
  wholePage?: boolean;
}

/** An alert with a Retry in place of what the failed parts show; parts that failed alike share one. */
export function PartAlerts({ parts, wholePage = false }: PartAlertsProps) {
  return groupFailures(parts).map(({ failure, failed }) => {
    const retry = () => failed.forEach((part) => void part.query?.refetch());
    const isRetrying = failed.some((part) => part.query?.isFetching);
    if (failure.kind === "failed") {
      return (
        <LoadFailedState key={failure.message} message={failure.message} onRetry={retry} isRetrying={isRetrying} />
      );
    }
    return (
      <UnreachableState
        key="unreachable"
        what={wholePage ? PART_NAME.page : failed[0].what}
        wholePage={wholePage}
        onRetry={retry}
        isRetrying={isRetrying}
      />
    );
  });
}

export function PartLoading() {
  return (
    <div className="flex justify-center p-6">
      <LoadingSpinner size={24} />
    </div>
  );
}
