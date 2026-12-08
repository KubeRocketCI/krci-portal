import { useMemo } from "react";
import {
  useDebouncedFindingFilterValues,
  useSettledPage,
} from "@/modules/platform/security/components/defectdojo/FindingFilter/hooks/useFindingFilter";
import { valuesToInputs, type PageSearch } from "../utils/search";

/** The requests of both lists: the values of the bar, once they settle, and the page keys of the URL. */
export function useExposedSecretsInputs({ codePage, runtimePage, rowsPerPage }: PageSearch, namespace: string) {
  const { values, settled } = useDebouncedFindingFilterValues();
  const settledCodePage = useSettledPage(codePage, settled);
  const settledRuntimePage = useSettledPage(runtimePage, settled);

  return useMemo(
    () =>
      valuesToInputs(values, { codePage: settledCodePage, runtimePage: settledRuntimePage, rowsPerPage }, namespace),
    [values, settledCodePage, settledRuntimePage, rowsPerPage, namespace]
  );
}
