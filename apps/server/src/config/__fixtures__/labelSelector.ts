const EQUALITY_TERM = /^([^=!<>,()\s]+)=([^=!<>,()\s]*)$/;
const SET_TERM = /^([^=!<>,()\s]+) in \(([^()]*)\)$/;
const LABEL_VALUE = /^(([A-Za-z0-9][-A-Za-z0-9_.]*)?[A-Za-z0-9])?$/;

function termsOf(selector: string): string[] {
  const terms: string[] = [];
  let depth = 0;
  let start = 0;
  for (let at = 0; at < selector.length; at++) {
    if (selector[at] === "(") depth++;
    if (selector[at] === ")") depth--;
    if (selector[at] === "," && depth === 0) {
      terms.push(selector.slice(start, at));
      start = at + 1;
    }
  }
  return [...terms, selector.slice(start)];
}

/** Equality terms `key=value` and set terms `key in (a,b)` joined by commas: the label selectors that the PipelineRun routes send. */
export function matchesSelector(
  labels: Record<string, string> | undefined,
  selector: string | undefined
): boolean {
  if (!selector) return true;
  return termsOf(selector).every((term) => {
    const equality = EQUALITY_TERM.exec(term);
    if (equality) return labels?.[equality[1]] === equality[2];
    const set = SET_TERM.exec(term);
    if (set) {
      const value = labels?.[set[1]];
      return value !== undefined && set[2].split(",").includes(value);
    }
    throw new Error(`fake label selector: term '${term}'`);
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
