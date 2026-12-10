import { ATTENTION_SEVERITIES } from "@my-project/shared";
import { plural } from "@/core/utils/format/plural";
import { OVERFLOW_TOLERANCE_PX } from "@/core/utils/horizontal-scroll";

export type AttentionSeverity = (typeof ATTENTION_SEVERITIES)[number];

export type AttentionCounts = Readonly<Record<AttentionSeverity, number>>;

/** A horizontal extent in client pixels. */
export interface Span {
  left: number;
  right: number;
}

export interface CardBox extends Span {
  /** The Stage's `spec.name`. */
  name: string;
}

export interface EdgeCue {
  side: "left" | "right";
  /** The cards on this side that are not fully in view. */
  hidden: number;
  /** The worst level among them: the word the cue prints. */
  severity: AttentionSeverity;
  /** How many of them hold each level; an Environment with both counts in both. */
  counts: AttentionCounts;
  /** The nearest card of the worst level, which a click brings into view. */
  target: string;
}

export interface EdgeCues {
  left: EdgeCue | null;
  right: EdgeCue | null;
}

export const NO_CUES: EdgeCues = { left: null, right: null };

function cueOf(
  side: EdgeCue["side"],
  hidden: readonly CardBox[],
  attention: ReadonlyMap<string, AttentionCounts>
): EdgeCue | null {
  const holding = (severity: AttentionSeverity) =>
    hidden.filter(({ name }) => (attention.get(name)?.[severity] ?? 0) > 0);
  const held = { Critical: holding("Critical"), High: holding("High") };
  const severity = ATTENTION_SEVERITIES.find((candidate) => held[candidate].length > 0);
  if (!severity) return null;

  const worst = held[severity];
  // The cards are in the order of the row: the nearest to the right edge is the first, to the left edge the last.
  const target = side === "right" ? worst[0] : worst[worst.length - 1];
  return {
    side,
    hidden: hidden.length,
    severity,
    counts: { Critical: held.Critical.length, High: held.High.length },
    target: target.name,
  };
}

/**
 * The cue at each edge of the row: there only while a card that is not fully in `viewport` on that side holds a
 * Critical or High vulnerability. A card that sticks out by `OVERFLOW_TOLERANCE_PX` or less is in view: layout rounds
 * sub-pixels. So is a card wider than the row that sticks out on both sides.
 */
export function edgeCues(
  cards: readonly CardBox[],
  viewport: Span,
  attention: ReadonlyMap<string, AttentionCounts>
): EdgeCues {
  const ordered = [...cards].sort((a, b) => a.left - b.left);
  const beyondLeft = (card: CardBox) => card.left < viewport.left - OVERFLOW_TOLERANCE_PX;
  const beyondRight = (card: CardBox) => card.right > viewport.right + OVERFLOW_TOLERANCE_PX;
  return {
    left: cueOf(
      "left",
      ordered.filter((card) => beyondLeft(card) && !beyondRight(card)),
      attention
    ),
    right: cueOf(
      "right",
      ordered.filter((card) => beyondRight(card) && !beyondLeft(card)),
      attention
    ),
  };
}

/** The cue's name and the first line of its tooltip: "2 Environments to the right: 1 with Critical, 1 with High vulnerabilities". */
export function cueSentence({ side, hidden, counts }: EdgeCue): string {
  const levels = ATTENTION_SEVERITIES.filter((severity) => counts[severity] > 0).map(
    (severity) => `${counts[severity]} with ${severity}`
  );
  return `${plural(hidden, "Environment")} to the ${side}: ${levels.join(", ")} vulnerabilities`;
}
