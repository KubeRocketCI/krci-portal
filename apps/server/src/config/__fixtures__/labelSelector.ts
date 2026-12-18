const EQUALITY_TERM = /^([^=!<>,()\s]+)=([^=!<>,()\s]*)$/;

/** Equality terms `key=value` joined by commas: the label selectors that the PipelineRun routes send. */
export function matchesSelector(
  labels: Record<string, string> | undefined,
  selector: string | undefined
): boolean {
  if (!selector) return true;
  return selector.split(",").every((term) => {
    const match = EQUALITY_TERM.exec(term);
    if (!match) throw new Error(`fake label selector: term '${term}'`);
    return labels?.[match[1]] === match[2];
  });
}
