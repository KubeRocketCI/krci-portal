import type { FindingsSummary, FindingsSummaryPart, VulnerabilitiesRequest } from "@my-project/shared";

export type PageState =
  | { kind: "loading" }
  | { kind: "loadFailed" }
  | { kind: "notConfigured" }
  | { kind: "unreachable" }
  /** Every scan of the level is missing. */
  | { kind: "noScanData" }
  | {
      kind: "blocks";
      parts: FindingsSummaryPart[];
      /** Some scan has findings. */
      showList: boolean;
      /** Two blocks draw tiles: a press sets the scan too, so the list holds what the tile counts. */
      scoped: boolean;
    };

/**
 * The request of the list. The scan narrows it only where two blocks draw tiles: a scan left in the URL after its block
 * went (another State, another Project) narrows nothing, so the list holds what the tiles that are left count.
 */
export function listInputOf(input: VulnerabilitiesRequest, state: PageState): VulnerabilitiesRequest {
  return state.kind === "blocks" && !state.scoped && input.level === "image" && input.scanner !== undefined
    ? { ...input, scanner: undefined }
    : input;
}

/** Whether the page draws the list: while the summary loads, so the two answers come together, and where a scan has findings. */
export function showsList(state: PageState): boolean {
  return state.kind === "loading" || (state.kind === "blocks" && state.showList);
}

/** What the page shows from the answer of the summary. A later read that fails keeps the answer there is. */
export function pageState({ data, isError }: { data: FindingsSummary | undefined; isError: boolean }): PageState {
  if (data === undefined) {
    return isError ? { kind: "loadFailed" } : { kind: "loading" };
  }
  if (data.state !== "data") {
    return { kind: data.state };
  }
  if (data.parts.every((part) => part.state === "noScanData")) {
    return { kind: "noScanData" };
  }

  const withData = data.parts.filter((part) => part.state === "data");
  return { kind: "blocks", parts: data.parts, showList: withData.length > 0, scoped: withData.length > 1 };
}
