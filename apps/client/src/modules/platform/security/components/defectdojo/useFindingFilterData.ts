import { useMemo } from "react";
import { sortByName } from "@/core/utils/sortByName";
import { useCodebaseWatchList } from "@/k8s/api/groups/KRCI/Codebase";
import type { ScopeData } from "./FindingFilter/utils";
import { useFindingsScope } from "./useFindingsScope";

export interface FindingFilterDataOptions {
  /** The installation namespace. */
  namespace: string;
  readCodebases?: boolean;
  scope?: ScopeData | null;
}

/** What the filter bar shows: the places of the scope and the Codebases to pick from. */
export function useFindingFilterData({ namespace, readCodebases = true, scope: given }: FindingFilterDataOptions) {
  const scope = useFindingsScope({ namespace }, { enabled: given === undefined });
  const codebasesWatch = useCodebaseWatchList({ namespace, queryOptions: { enabled: readCodebases } });
  const loaded = scope.data?.state === "data" ? scope.data : null;
  const scopeData = given === undefined ? loaded : given;
  const codebases = useMemo(
    () => codebasesWatch.data.array.map((codebase) => codebase.metadata.name).sort(sortByName),
    [codebasesWatch.data.array]
  );

  return { scope: scopeData, codebases };
}
