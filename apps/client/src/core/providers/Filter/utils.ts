import { FilterValueMap } from "./types";

const scalarToString = (value: unknown): string | undefined =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean" ? String(value) : undefined;

const canonicalUrlText = (parsed: unknown): string =>
  typeof parsed === "object" && parsed !== null ? JSON.stringify(parsed) : String(parsed);

/**
 * A search param value parsed by the router, in the shape of its filter default, or `undefined` to keep the default.
 * The router JSON-parses each value and rewrites the URL to its canonical text:
 * `?search=1e3` arrives as the number 1000 and the URL becomes `?search=1000`.
 * - Missing or empty value: the default.
 * - String default: the parsed string, else the canonical text.
 * - Array default: a string list. A value that is not a list is one element; a list element that is not a scalar is dropped.
 * - Other default: a parsed value of the same `typeof`.
 */
export const readUrlFilterValue = (parsed: unknown, defaultValue: unknown): unknown => {
  if (parsed === undefined || parsed === "") {
    return undefined;
  }

  const text = typeof parsed === "string" ? parsed : canonicalUrlText(parsed);

  if (typeof defaultValue === "string") {
    return text;
  }

  if (Array.isArray(defaultValue)) {
    return Array.isArray(parsed)
      ? parsed.map(scalarToString).filter((value): value is string => value !== undefined)
      : [text];
  }

  return typeof parsed === typeof defaultValue ? parsed : undefined;
};

/**
 * The subset of `values` that differs from `defaultValues`, limited to `filterKeys`.
 * An empty array and an empty string count as default. This is the shape written to the URL.
 */
export const getNonDefaultFilterValues = <Values extends FilterValueMap>(
  values: Partial<Values>,
  defaultValues: Values,
  filterKeys: readonly string[] = Object.keys(defaultValues)
): Partial<Values> => {
  const result: Record<string, unknown> = {};

  for (const key of filterKeys) {
    const currentValue = values[key];
    const defaultValue = defaultValues[key];

    if (Array.isArray(currentValue)) {
      if (currentValue.length > 0) {
        result[key] = currentValue;
      }
    } else if (typeof currentValue === "string") {
      if (currentValue !== "" && currentValue !== defaultValue) {
        result[key] = currentValue;
      }
    } else if (currentValue !== undefined && currentValue !== defaultValue) {
      result[key] = currentValue;
    }
  }

  return result as Partial<Values>;
};
