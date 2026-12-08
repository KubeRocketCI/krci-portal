import { useMemo } from "react";
import { sortByName } from "@/core/utils/sortByName";
import { useCodebaseWatchList } from "@/k8s/api/groups/KRCI/Codebase";
import { useFindingsScope } from "./useFindingsScope";

export interface FindingFilterDataOptions {
  /** The installation namespace. */
  namespace: string;
  readCodebases?: boolean;
}

/** What the filter bar shows: the places of the scope and the Codebases to pick from. */
export function useFindingFilterData({ namespace, readCodebases = true }: FindingFilterDataOptions) {
  const scope = useFindingsScope({ namespace });
  const codebasesWatch = useCodebaseWatchList({ namespace, queryOptions: { enabled: readCodebases } });
  const scopeData = scope.data?.state === "data" ? scope.data : null;
  const codebases = useMemo(
    () => codebasesWatch.data.array.map((codebase) => codebase.metadata.name).sort(sortByName),
    [codebasesWatch.data.array]
  );

  return { scope: scopeData, codebases };
}
