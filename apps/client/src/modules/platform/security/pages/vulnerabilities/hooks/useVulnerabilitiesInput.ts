import { useMemo } from "react";
import type { VulnerabilitiesRequest } from "@my-project/shared";
import {
  useDebouncedFindingFilterValues,
  useSettledPage,
} from "@/modules/platform/security/components/defectdojo/FindingFilter/hooks/useFindingFilter";
import { valuesToInput, type PageSearch } from "../utils/search";

/** The request of the list: the values of the bar, once they settle, and the page keys of the URL. */
export function useVulnerabilitiesInput({ page, rowsPerPage }: PageSearch, namespace: string): VulnerabilitiesRequest {
  const { values, settled } = useDebouncedFindingFilterValues();
  const settledPage = useSettledPage(page, settled);

  return useMemo(
    () => valuesToInput(values, { page: settledPage, rowsPerPage }, namespace),
    [values, settledPage, rowsPerPage, namespace]
  );
}
