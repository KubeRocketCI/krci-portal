import isEqual from "lodash/isEqual";
import { useCallback, useState } from "react";
import { useOnScrollLayoutChange } from "@/core/hooks/use-on-scroll-layout-change";
import { revealElement } from "@/core/utils/reveal";
import { selectEnvironmentLabel } from "../../PipelineEnvironmentCard/constants";
import { NO_CUES, edgeCues, type AttentionCounts, type EdgeCue, type EdgeCues } from "../edgeCues";

/** The slot of each card in the row; its `data-environment` is the Stage's `spec.name`. */
const CARD_SELECTOR = "[data-environment]";

const cardsOf = (scroller: HTMLElement) => Array.from(scroller.querySelectorAll<HTMLElement>(CARD_SELECTOR));

/**
 * The cue of each edge of the row, from the boxes of its cards against the visible width of `scroller`, the element
 * that scrolls sideways. A measurement that changes no cue keeps the cues as they are, so a scroll does not render the
 * row again. With no Environment in `attention` no cue is possible, and nothing is watched.
 */
export function useEdgeCues(scroller: HTMLElement | null, attention: ReadonlyMap<string, AttentionCounts>): EdgeCues {
  const [cues, setCues] = useState<EdgeCues>(NO_CUES);
  const watched = attention.size > 0 ? scroller : null;

  const measure = useCallback(() => {
    if (!watched) {
      setCues(NO_CUES);
      return;
    }
    const left = watched.getBoundingClientRect().left + watched.clientLeft;
    const cards = cardsOf(watched).map((card) => {
      const box = card.getBoundingClientRect();
      return { name: card.dataset.environment ?? "", left: box.left, right: box.right };
    });
    const next = edgeCues(cards, { left, right: left + watched.clientWidth }, attention);
    setCues((previous) => (isEqual(previous, next) ? previous : next));
  }, [watched, attention]);

  useOnScrollLayoutChange(watched, measure);

  return cues;
}

/**
 * Brings the cue's target into view, centred in the row, and marks it. A keyboard activation (`detail` 0) moves the
 * focus to the target's Select link, because the cue may leave once the card is revealed; `preventScroll` keeps the
 * focus from cutting the smooth scroll short.
 */
export function revealCueTarget(scroller: HTMLElement, cue: EdgeCue, event: Pick<MouseEvent, "detail">): void {
  const card = cardsOf(scroller).find((element) => element.dataset.environment === cue.target);
  revealElement(card, { block: "nearest", inline: "center" });
  if (event.detail === 0) {
    // A Stage name is a DNS label: it needs no escaping in the selector.
    card
      ?.querySelector<HTMLElement>(`a[aria-label="${selectEnvironmentLabel(cue.target)}"]`)
      ?.focus({ preventScroll: true });
  }
}
