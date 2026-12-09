import { prefersReducedMotion } from "@/core/hooks/use-reduced-motion";
import { OVERFLOW_TOLERANCE_PX } from "@/core/utils/horizontal-scroll";

/** How long the mark of a revealed region stays; a second reveal restarts it. */
export const REVEAL_MARK_MS = 1200;

/**
 * Put on every region a control reveals: it keeps the fixed header and a 1 rem gap above the region, and 1 rem below,
 * so that the header never covers the region's top and the window edge never cuts its mark. Both axes read it.
 */
export const REVEAL_SCROLL_MARGIN_CLASS = "scroll-mt-[calc(var(--header-height)+1rem)] scroll-mb-4";

/** The ring in the focus color; the region keeps its own shape. */
const MARK_CLASSES = ["ring-2", "ring-ring", "ring-offset-2", "ring-offset-background"];

export interface RevealOptions {
  /** Default `start`. */
  block?: ScrollLogicalPosition;
  /** Default `nearest`. Ignored by the `vertical` axis. */
  inline?: ScrollLogicalPosition;
  /** Mark the region for `REVEAL_MARK_MS`. Default true. */
  mark?: boolean;
  /**
   * `both` (the default) hands the scroll to `scrollIntoView`, which also moves every horizontal scroller around the
   * region. `vertical` moves only the vertical scrollers and the page and never changes a `scrollLeft`: for a region
   * inside a table that scrolls sideways, which `both` would shift and cut on the left.
   */
  axis?: "both" | "vertical";
}

/**
 * One pending removal per element: a second reveal restarts the mark, and the first timer never clears it. `added`
 * holds only the classes the mark added, so a region that had a ring of its own keeps it.
 */
const marks = new WeakMap<HTMLElement, { timer: number; added: string[] }>();

function markElement(element: HTMLElement): void {
  const previous = marks.get(element);
  window.clearTimeout(previous?.timer);
  const added = previous?.added ?? MARK_CLASSES.filter((name) => !element.classList.contains(name));
  element.classList.add(...added);
  marks.set(element, {
    added,
    timer: window.setTimeout(() => {
      element.classList.remove(...added);
      marks.delete(element);
    }, REVEAL_MARK_MS),
  });
}

/** A vertical extent in viewport coordinates. */
interface Span {
  top: number;
  bottom: number;
}

const SCROLLING_OVERFLOW = new Set(["auto", "scroll", "overlay"]);

/** A smaller move is not made: it would only round the scroll position. */
const MIN_MOVE_PX = 0.5;

/** A computed length in px; a percentage (of `scroll-padding`) is of `base`, the height of the scrollport. */
function pixels(value: string, base = 0): number {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return 0;
  return value.trim().endsWith("%") ? (parsed / 100) * base : parsed;
}

/** How far a scroller moves so that `target` meets `view` as `block` asks, by the rules of `scrollIntoView`. */
function scrollDelta(target: Span, view: Span, block: ScrollLogicalPosition): number {
  switch (block) {
    case "start":
      return target.top - view.top;
    case "end":
      return target.bottom - view.bottom;
    case "center":
      return (target.top + target.bottom - view.top - view.bottom) / 2;
    case "nearest": {
      const above = target.top < view.top;
      const below = target.bottom > view.bottom;
      // In view, or covering the view: no move.
      if (above === below) return 0;
      // As `scrollIntoView`: a region taller than the view keeps in place the edge it has in view.
      const taller = target.bottom - target.top > view.bottom - view.top;
      if (above) return taller ? target.bottom - view.bottom : target.top - view.top;
      return taller ? target.top - view.top : target.bottom - view.bottom;
    }
  }
}

const pageScroller = () => (document.scrollingElement as HTMLElement | null) ?? document.documentElement;

function verticalScrollers(element: HTMLElement): HTMLElement[] {
  const page = pageScroller();
  const scrollers: HTMLElement[] = [];
  for (let parent = element.parentElement; parent && parent !== page; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    const overflows = parent.scrollHeight - parent.clientHeight > OVERFLOW_TOLERANCE_PX;
    if (overflows && SCROLLING_OVERFLOW.has(style.overflowY)) scrollers.push(parent);
    // A scroll of the page does not move what a fixed layer holds.
    if (style.position === "fixed") return scrollers;
  }
  scrollers.push(page);

  return scrollers;
}

/** The part of a scroller that shows content: its padding box less its `scroll-padding`; the viewport for the page. */
function visibleSpan(scroller: HTMLElement): Span {
  const style = getComputedStyle(scroller);
  const top = scroller === pageScroller() ? 0 : scroller.getBoundingClientRect().top + scroller.clientTop;
  const height = scroller.clientHeight;

  return {
    top: top + pixels(style.scrollPaddingTop, height),
    bottom: top + height - pixels(style.scrollPaddingBottom, height),
  };
}

/**
 * Brings the element into view by vertical moves alone, innermost scroller first. The element's box is shifted by
 * each move applied, so the next scroller works from the right box and smooth scrolling needs no wait between moves.
 */
function revealVertically(element: HTMLElement, block: ScrollLogicalPosition, behavior: ScrollBehavior): void {
  // A detached element has an empty box at the top of the viewport: no scroller would bring it into view.
  if (!element.isConnected) return;
  const style = getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  const target = {
    top: rect.top - pixels(style.scrollMarginTop),
    bottom: rect.bottom + pixels(style.scrollMarginBottom),
  };
  for (const scroller of verticalScrollers(element)) {
    const delta = scrollDelta(target, visibleSpan(scroller), block);
    const maxTop = scroller.scrollHeight - scroller.clientHeight;
    const nextTop = Math.min(Math.max(scroller.scrollTop + delta, 0), maxTop);
    const applied = nextTop - scroller.scrollTop;
    if (Math.abs(applied) < MIN_MOVE_PX) continue;

    scroller.scrollTo({ top: nextTop, behavior });
    target.top -= applied;
    target.bottom -= applied;
  }
}

/**
 * A click the page handles itself: the primary button, no Ctrl, Cmd, Shift or Alt. Any other click opens the link
 * elsewhere, so a control reveals only after a plain click.
 */
export function isPlainClick(event: Pick<MouseEvent, "button" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey">) {
  return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}

/**
 * Brings the region a control just changed into view, smoothly unless the reader asked for reduced motion, and marks
 * it. Call it after the change has rendered: from an effect, or from an animation frame after a navigation.
 */
export function revealElement(
  element: HTMLElement | null | undefined,
  { block = "start", inline = "nearest", mark = true, axis = "both" }: RevealOptions = {}
): void {
  if (!element) return;

  const behavior: ScrollBehavior = prefersReducedMotion() ? "auto" : "smooth";
  if (axis === "vertical") {
    revealVertically(element, block, behavior);
  } else {
    element.scrollIntoView({ behavior, block, inline });
  }

  if (mark) markElement(element);
}
