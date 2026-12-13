/** By code unit, not `localeCompare`: the server and every browser order the same way. */
export function compareNames(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}
