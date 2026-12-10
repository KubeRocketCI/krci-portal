/** Equality terms `key=value` joined by commas: the label selectors that the PipelineRun routes send. */
export function matchesSelector(
  labels: Record<string, string> | undefined,
  selector: string | undefined
): boolean {
  if (!selector) return true;
  return selector.split(",").every((term) => {
    const [key, value] = term.split("=");
    return labels?.[key] === value;
  });
}
