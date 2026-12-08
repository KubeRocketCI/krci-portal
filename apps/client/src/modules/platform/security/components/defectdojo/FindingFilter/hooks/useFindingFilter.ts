import { useCallback, useState } from "react";
import { useStore } from "@tanstack/react-form";
import { useDebouncedValue } from "@/core/hooks/useDebouncedValue";
import { useFilterContext } from "@/core/providers/Filter";
import type { FindingFilterValues } from "../types";

/**
 * The filter of the page: the form, Clear, and `patchValues`, which changes some values in one write of the URL.
 */
export function useFindingFilter() {
  const context = useFilterContext<unknown, FindingFilterValues>();
  const { form, applyValues } = context;

  const patchValues = useCallback(
    (patch: Partial<FindingFilterValues>) => applyValues({ ...form.state.values, ...patch }),
    [form, applyValues]
  );

  return { ...context, patchValues };
}

/**
 * The values a list request is built from. A change reaches the list a debounce delay after the last one, which
 * matters for Search only. `settled`: the values are the ones in the form.
 */
export function useDebouncedFindingFilterValues(): { values: FindingFilterValues; settled: boolean } {
  const { form } = useFindingFilter();
  const live = useStore(form.store, (state) => state.values);
  const values = useDebouncedValue(live);

  return { values, settled: values === live };
}

/**
 * The page of a list request. A filter change drops the page from the URL at once and the values reach the list later:
 * until they settle, the request keeps the last settled page, so no request pairs the old filters with the first page.
 */
export function useSettledPage(page: number | undefined, settled: boolean): number | undefined {
  const [settledPage, setSettledPage] = useState(page);
  if (settled && settledPage !== page) {
    setSettledPage(page);
  }

  return settled ? page : settledPage;
}
