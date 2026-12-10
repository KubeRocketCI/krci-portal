import { useMemo, useState } from "react";
import {
  summaryScopeOf,
  type ExposedSecretsRequest,
  type FindingsSummary,
  type FindingsSummaryPart,
} from "@my-project/shared";
import { hasNoTiles, listPartOf, readOf } from "../utils/counts";
import { sectionStateOf } from "../utils/sectionState";
import { useExposedSecrets } from "./useExposedSecrets";
import { useExposedSecretsSummary } from "./useExposedSecretsSummary";

/** A secrets summary holds one part: the scan type of the section. */
function summaryPartOf(summary: FindingsSummary | undefined): FindingsSummaryPart | undefined {
  return summary?.state === "data" ? summary.parts.at(0) : undefined;
}

/** The message of a read that failed with no answer to show. */
const failureOf = (read: { isError: boolean; data: unknown; error: { message: string } | null }) =>
  read.isError && read.data === undefined ? (read.error?.message ?? "") : undefined;

/**
 * One section of the page: its list, and the part its tiles, or its status, are drawn from. What the section reads
 * besides the list is `readOf`'s: the part the section last had stays on screen while a later read is on its way.
 */
export function useSecretsSection(input: ExposedSecretsRequest | null) {
  const scope = input && summaryScopeOf(input);
  const key = scope && JSON.stringify(scope);
  const [kept, setKept] = useState<{ key: string; part: FindingsSummaryPart } | null>(null);
  const keptPart = kept && kept.key === key ? kept.part : undefined;

  const listInput = input?.severity !== undefined && hasNoTiles(keptPart) ? null : input;
  const list = useExposedSecrets(listInput);
  // A placeholder is the answer to an earlier request: it says nothing of this scope.
  const answer = list.isPlaceholderData ? undefined : list.data;
  // Memoized: `fresh` is compared with the kept part by identity, and a new object every render would never settle.
  const listPart = useMemo(() => (input ? listPartOf(answer, input) : null), [input, answer]);
  const read = readOf(input, answer, listPart, keptPart);
  const summary = useExposedSecretsSummary(
    scope && read ? { ...scope, ...(read === "date" && { newestOnly: true }) } : null
  );

  const fresh = listPart ?? summaryPartOf(summary.data);
  if (fresh && key && (kept?.key !== key || kept.part !== fresh)) {
    setKept({ key, part: fresh });
  }

  const state = sectionStateOf({
    input,
    // A list with no row says the counts kept for its scope are out of date: only the date read can answer.
    part: fresh ?? (read === "date" ? undefined : keptPart),
    readsDate: read === "date",
    failure: failureOf(list) ?? failureOf(summary),
  });

  // refetch() runs a skipToken query and fails it ("Missing queryFn"): refetch only what the section asks for.
  const retry = () => {
    if (listInput) void list.refetch();
    if (read) void summary.refetch();
  };

  return {
    state,
    list,
    /** The answers of every read the section made, for the states of the whole page. */
    answers: [list.data?.state, summary.data?.state],
    isFetching: list.isFetching || summary.isFetching,
    retry,
  };
}
