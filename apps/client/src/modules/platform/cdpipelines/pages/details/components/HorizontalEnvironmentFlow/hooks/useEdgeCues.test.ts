import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OVERFLOW_TOLERANCE_PX } from "@/core/utils/horizontal-scroll";
import { REVEAL_MARK_MS } from "@/core/utils/reveal";
import { setReducedMotion } from "@/test/utils/reduced-motion";
import { selectEnvironmentLabel } from "../../PipelineEnvironmentCard/constants";
import type { AttentionCounts, EdgeCue } from "../edgeCues";
import { revealCueTarget, useEdgeCues } from "./useEdgeCues";

const ROW_WIDTH = 1000;
const SCROLLBAR_PX = 17;
/** The visible width of the row: its client width, the scrollbar left out. */
const VISIBLE = ROW_WIDTH - SCROLLBAR_PX;

/** A box of `getBoundingClientRect`: the horizontal extent given, a fixed height. */
const rect = (left: number, right: number) =>
  ({ left, right, top: 0, bottom: 100, width: right - left, height: 100, x: left, y: 0 }) as DOMRect;

/**
 * A row `ROW_WIDTH` px wide with its scrollbar inside, and a card of 200 px every 300 px, each with its Select link and
 * its title link; `place(start)` moves the first card to `start`.
 */
function createRow(names: readonly string[]) {
  const scroller = document.createElement("div");
  Object.defineProperty(scroller, "clientWidth", { value: VISIBLE, configurable: true });
  scroller.getBoundingClientRect = () => rect(0, ROW_WIDTH);
  const cards = names.map((name) => {
    const card = document.createElement("div");
    card.dataset.environment = name;
    const select = document.createElement("a");
    select.href = `?environment=${name}`;
    select.setAttribute("aria-label", selectEnvironmentLabel(name));
    const title = document.createElement("a");
    title.href = `/stages/${name}`;
    title.textContent = name;
    card.append(select, title);
    scroller.appendChild(card);
    return card;
  });
  const place = (start: number) =>
    cards.forEach((card, index) => {
      card.getBoundingClientRect = () => rect(start + index * 300, start + index * 300 + 200);
    });
  place(0);
  document.body.appendChild(scroller);

  return { scroller, cards, place };
}

const CRITICAL: ReadonlyMap<string, AttentionCounts> = new Map([
  ["a", { Critical: 1, High: 0 }],
  ["d", { Critical: 1, High: 0 }],
]);

afterEach(() => {
  document.body.innerHTML = "";
});

describe("useEdgeCues", () => {
  it("measures the cards against the visible width of the row, and again after a scroll", () => {
    const { scroller, place } = createRow(["a", "b", "c", "d"]);

    const { result } = renderHook(() => useEdgeCues(scroller, CRITICAL));

    // d spans 900 to 1100: past the visible width.
    expect(result.current.left).toBeNull();
    expect(result.current.right).toMatchObject({ severity: "Critical", target: "d", hidden: 1 });

    place(-200);
    act(() => {
      scroller.dispatchEvent(new Event("scroll"));
    });

    expect(result.current.left).toMatchObject({ severity: "Critical", target: "a", hidden: 1 });
    expect(result.current.right).toBeNull();
  });

  it("keeps the cues it has after a scroll that changes none of them, so the row does not render again", () => {
    const { scroller, place } = createRow(["a", "b", "c", "d"]);
    const { result } = renderHook(() => useEdgeCues(scroller, CRITICAL));
    const before = result.current;

    // The cards move by the tolerance: a stays in view, d stays out of it.
    place(-OVERFLOW_TOLERANCE_PX);
    act(() => {
      scroller.dispatchEvent(new Event("scroll"));
    });

    expect(result.current).toBe(before);
  });

  it("watches nothing while no Environment of the answer holds Critical or High", () => {
    const { scroller } = createRow(["a", "b", "c", "d"]);
    const listen = vi.spyOn(scroller, "addEventListener");

    const { result } = renderHook(() => useEdgeCues(scroller, new Map()));

    expect(listen).not.toHaveBeenCalled();
    expect(result.current).toEqual({ left: null, right: null });
  });

  it("starts to watch once the answer brings an Environment with Critical or High", () => {
    const { scroller } = createRow(["a", "b", "c", "d"]);
    const none: ReadonlyMap<string, AttentionCounts> = new Map();
    const { result, rerender } = renderHook(({ attention }) => useEdgeCues(scroller, attention), {
      initialProps: { attention: none },
    });

    rerender({ attention: CRITICAL });

    expect(result.current.right).toMatchObject({ severity: "Critical", target: "d", hidden: 1 });
  });

  it("shows no cue without a row", () => {
    const { result } = renderHook(() => useEdgeCues(null, CRITICAL));

    expect(result.current).toEqual({ left: null, right: null });
  });
});

describe("revealCueTarget", () => {
  const CUE: EdgeCue = {
    side: "right",
    hidden: 1,
    severity: "Critical",
    counts: { Critical: 1, High: 0 },
    target: "d",
  };

  beforeEach(() => {
    vi.useFakeTimers();
    setReducedMotion(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("centres the target card in the row, smoothly, and marks it for a moment", () => {
    const { scroller, cards } = createRow(["a", "b", "c", "d"]);
    const target = cards[3];
    const scrollIntoView = vi.spyOn(target, "scrollIntoView");

    revealCueTarget(scroller, CUE, { detail: 1 });

    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "nearest", inline: "center" });
    expect(target).toHaveClass("ring-2");
    vi.advanceTimersByTime(REVEAL_MARK_MS);
    expect(target).not.toHaveClass("ring-2");
  });

  it("jumps without animation for a reader who asked for reduced motion", () => {
    setReducedMotion(true);
    const { scroller, cards } = createRow(["a", "b", "c", "d"]);
    const scrollIntoView = vi.spyOn(cards[3], "scrollIntoView");

    revealCueTarget(scroller, CUE, { detail: 1 });

    expect(scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ behavior: "auto" }));
  });

  it("moves the focus of a keyboard activation to the target's Select link, without a scroll of its own", () => {
    const { scroller, cards } = createRow(["a", "b", "c", "d"]);
    const select = cards[3].querySelector<HTMLElement>(`[aria-label="${selectEnvironmentLabel("d")}"]`);
    const focus = vi.spyOn(select as HTMLElement, "focus");

    revealCueTarget(scroller, CUE, { detail: 0 });

    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(select);
  });

  it("leaves the focus where it is after a pointer click", () => {
    const { scroller } = createRow(["a", "b", "c", "d"]);
    const button = document.createElement("button");
    document.body.appendChild(button);
    button.focus();

    revealCueTarget(scroller, CUE, { detail: 1 });

    expect(document.activeElement).toBe(button);
  });
});
