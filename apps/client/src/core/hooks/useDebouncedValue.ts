import { useEffect, useState } from "react";

export const DEFAULT_DEBOUNCE_MS = 300;

/**
 * Returns a debounced version of the provided value.
 * The returned value only updates after the specified delay
 * has passed without the input value changing.
 */
export function useDebouncedValue<T>(value: T, delayMs = DEFAULT_DEBOUNCE_MS): T {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedValue(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debouncedValue;
}
