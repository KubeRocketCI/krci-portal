const EQUALITY_TERM = /^([^=!<>,()\s]+)=([^=!<>,()\s]*)$/;
const LABEL_VALUE = /^(([A-Za-z0-9][-A-Za-z0-9_.]*)?[A-Za-z0-9])?$/;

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

export function invalidSelectorValue(
  selector: string | undefined
): string | undefined {
  if (!selector) return undefined;
  return selector
    .split(",")
    .map((term) => term.slice(term.indexOf("=") + 1))
    .find((value) => value.length > 63 || !LABEL_VALUE.test(value));
}
