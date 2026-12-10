import type { ExposedSecretsRequest, FindingsSummaryPart } from "@my-project/shared";

export type SectionState =
  /** No part yet: tile-shaped skeletons. `showList`: the card holds the list, or its spinner. */
  | { kind: "loading"; showList: boolean }
  | { kind: "loadFailed"; message: string }
  /** Runtime under Mitigated: no request, a note. */
  | { kind: "mitigated" }
  | { kind: "noScanData" }
  /** Clean or not running: the caption, a chip and a sentence, no tiles and no list. */
  | { kind: "status"; part: FindingsSummaryPart }
  | { kind: "tiles"; part: FindingsSummaryPart };

export interface SectionAnswers {
  /** `null`: not asked for. */
  input: ExposedSecretsRequest | null;
  /** The counts of the scope: from the list, the summary or the date read, or kept from the last of them. */
  part: FindingsSummaryPart | undefined;
  /** The date of a list with no row is being read: the answer is a chip, so the list is not drawn before it. */
  readsDate: boolean;
  /** The message of the list, or of a summary or date read, that failed with no answer. */
  failure: string | undefined;
}

/**
 * What a section shows from its answers: the part decides. A Code scope whose tests are all closed has no scan to speak
 * of: only Runtime has "Not running".
 */
export function sectionStateOf({ input, part, readsDate, failure }: SectionAnswers): SectionState {
  if (input === null) {
    return { kind: "mitigated" };
  }

  if (part) {
    switch (part.state) {
      case "data":
        return { kind: "tiles", part };
      case "clean":
        return { kind: "status", part };
      case "notRunning":
        return input.level === "runtime" ? { kind: "status", part } : { kind: "noScanData" };
      case "noScanData":
        return { kind: "noScanData" };
    }
  }

  if (failure !== undefined) {
    return { kind: "loadFailed", message: failure };
  }
  return { kind: "loading", showList: !readsDate };
}

export function showsList(state: SectionState): boolean {
  return state.kind === "tiles" || (state.kind === "loading" && state.showList);
}

/** The cross-link to Vulnerabilities: where the section has a scope to open, and not where its source failed. */
export function showsCrossLink(state: SectionState): boolean {
  return (
    state.kind === "tiles" || state.kind === "noScanData" || (state.kind === "status" && state.part.state === "clean")
  );
}

/** The whole page is one state when DefectDojo is not connected or does not answer: not connected wins. */
export function outageOf(answers: readonly (string | undefined)[]): "notConfigured" | "unreachable" | null {
  if (answers.includes("notConfigured")) {
    return "notConfigured";
  }
  return answers.includes("unreachable") ? "unreachable" : null;
}
