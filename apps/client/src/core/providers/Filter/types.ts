import { ReactNode } from "react";
import { useAppForm } from "@/core/components/form";

export type FilterValueMap = Record<string, unknown>;

export type MatchFunction<Item, Value> = (item: Item, value: Value) => boolean;

export type MatchFunctions<Item, Values extends FilterValueMap> = {
  [K in keyof Values]?: MatchFunction<Item, Values[K]>;
};

export interface FilterProviderProps<Item, Values extends FilterValueMap> {
  children: ReactNode;
  /** With `syncWithUrl`, a URL value is read in the shape of its default; see `readUrlFilterValue`. */
  defaultValues: Values;
  matchFunctions: MatchFunctions<Item, Values>;
  syncWithUrl?: boolean;
  /**
   * Applied to values read from the URL (when `syncWithUrl`) and to values passed to
   * `applyValues`, before they reach the form: returns the values to change, or all of them (the
   * provider merges the result over its input), so a link and a write reach the same state. Also
   * usable to translate a legacy URL vocabulary onto current filter values.
   */
  normalizeUrlValues?: (values: Partial<Values>) => Partial<Values>;
  /**
   * With `syncWithUrl`: search params that are not filters and are removed in the same navigation as every filter
   * write, e.g. the page of the list that a filter change must start again, or a key of an old link that no filter
   * reads. Every write removes them, `reset()` and `applyValues` too, also when no filter changes. Pass a constant.
   */
  resetKeys?: readonly string[];
}

// Internal helper to capture the form type
// eslint-disable-next-line @typescript-eslint/no-unused-vars
function useFilterFormInternal<Values extends FilterValueMap>(defaultValues: Values) {
  const form = useAppForm({
    defaultValues,
  });
  return form;
}

// Type for the form instance returned by useAppForm
export type FilterFormApi<Values extends FilterValueMap> = ReturnType<typeof useFilterFormInternal<Values>>;

/** Used only when the provider has `syncWithUrl`; otherwise no navigation happens. */
export interface ApplyFilterValuesOptions {
  /** Non-filter search params written in the same navigation, e.g. `{ view: id }`. `undefined` removes a param. */
  search?: Record<string, unknown>;
  /** Defaults to true. Pass false to add a browser history entry. */
  replace?: boolean;
}

export interface FilterContextValue<Item, Values extends FilterValueMap> {
  form: FilterFormApi<Values>;
  filterFunction: (item: Item) => boolean;
  reset: () => void;
  /**
   * Replaces every filter value: keys missing from `values` return to their defaults.
   * `normalizeUrlValues` runs on the result. With `syncWithUrl`, the URL is written in one navigation;
   * without it, `options` is ignored.
   */
  applyValues: (values: Partial<Values>, options?: ApplyFilterValuesOptions) => void;
  isDefaultValue: boolean;
}
