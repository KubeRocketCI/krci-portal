const GROUPED = new Intl.NumberFormat("en-US");

/** A count with its thousands grouped, "1,604", the same in every browser whatever its language. */
export function formatCount(value: number): string {
  return GROUPED.format(value);
}
