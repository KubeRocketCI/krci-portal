import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setReducedMotion } from "@/test/utils/reduced-motion";
import { REVEAL_MARK_MS, isPlainClick, revealElement } from "./index";

const MARK = ["ring-2", "ring-ring", "ring-offset-2", "ring-offset-background"];

const createTarget = () => {
  const element = document.createElement("section");
  element.scrollIntoView = vi.fn();

  return element;
};

describe("revealElement", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setReducedMotion(false);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does nothing without an element", () => {
    expect(() => revealElement(null)).not.toThrow();
    expect(() => revealElement(undefined)).not.toThrow();
  });

  it("scrolls smoothly to the start of the region by default", () => {
    const target = createTarget();

    revealElement(target);

    expect(target.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "start", inline: "nearest" });
  });

  it("passes its block and inline options on", () => {
    const target = createTarget();

    revealElement(target, { block: "center", inline: "center" });

    expect(target.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "center", inline: "center" });
  });

  it("jumps without animation when the reader asked for reduced motion, and still marks the region", () => {
    setReducedMotion(true);
    const target = createTarget();

    revealElement(target, { block: "nearest" });

    expect(target.scrollIntoView).toHaveBeenCalledWith({ behavior: "auto", block: "nearest", inline: "nearest" });
    expect([...target.classList]).toEqual(MARK);
  });

  it("marks the region with a ring in the focus color for the mark time", () => {
    const target = createTarget();

    revealElement(target);

    expect([...target.classList]).toEqual(MARK);

    vi.advanceTimersByTime(REVEAL_MARK_MS - 1);
    expect([...target.classList]).toEqual(MARK);

    vi.advanceTimersByTime(1);
    expect(target.classList.length).toBe(0);
  });

  it("keeps the element's own classes after the mark", () => {
    const target = createTarget();
    target.className = "rounded-lg border";

    revealElement(target);
    vi.advanceTimersByTime(REVEAL_MARK_MS);

    expect(target.className).toBe("rounded-lg border");
  });

  it("keeps a ring the element had before the mark", () => {
    const target = createTarget();
    target.className = "rounded-lg ring-2 ring-ring";

    revealElement(target);
    expect([...target.classList]).toEqual(expect.arrayContaining(MARK));
    vi.advanceTimersByTime(REVEAL_MARK_MS - 100);
    revealElement(target);
    vi.advanceTimersByTime(REVEAL_MARK_MS);

    expect(target.className).toBe("rounded-lg ring-2 ring-ring");
  });

  it("keeps one mark for two reveals, until the mark time after the second", () => {
    const target = createTarget();

    revealElement(target);
    vi.advanceTimersByTime(REVEAL_MARK_MS - 100);
    revealElement(target);
    vi.advanceTimersByTime(200);

    expect([...target.classList]).toEqual(MARK);

    vi.advanceTimersByTime(REVEAL_MARK_MS - 201);
    expect([...target.classList]).toEqual(MARK);

    vi.advanceTimersByTime(1);
    expect(target.classList.length).toBe(0);
  });

  it("leaves no mark when asked not to", () => {
    const target = createTarget();

    revealElement(target, { mark: false });

    expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(target.classList.length).toBe(0);
  });
});

describe("isPlainClick", () => {
  const click = (init: MouseEventInit = {}) => new MouseEvent("click", { button: 0, ...init });

  it("is true for a primary click with no modifier", () => {
    expect(isPlainClick(click())).toBe(true);
  });

  it.each([
    ["Ctrl", { ctrlKey: true }],
    ["Cmd", { metaKey: true }],
    ["Shift", { shiftKey: true }],
    ["Alt", { altKey: true }],
  ])("is false with %s held: the browser opens the link elsewhere", (_, init) => {
    expect(isPlainClick(click(init))).toBe(false);
  });

  it.each([1, 2])("is false for button %i", (button) => {
    expect(isPlainClick(click({ button }))).toBe(false);
  });
});

type Overrides = Record<string, unknown>;

/** jsdom has no layout: each test places the region and its containers by their boxes, in viewport coordinates. */
describe("revealElement with axis vertical", () => {
  const styles = new Map<Element, Record<string, string>>();
  const saved: Array<[object, string, PropertyDescriptor | undefined]> = [];
  const page = document.documentElement;

  const define = (element: object, properties: Overrides) => {
    for (const [name, value] of Object.entries(properties)) {
      saved.push([element, name, Object.getOwnPropertyDescriptor(element, name)]);
      Object.defineProperty(element, name, { value, writable: true, configurable: true });
    }
  };

  const style = (element: Element, declared: Record<string, string>) => styles.set(element, declared);

  /** The page: 800 px of window over 3000 px of content. */
  const setPage = ({ scrollTop = 0, scrollHeight = 3000, clientHeight = 800 } = {}) =>
    define(page, { scrollTop, scrollHeight, clientHeight, scrollTo: vi.fn() });

  const placeTarget = (parent: Element, top: number, height: number) => {
    const target = createTarget();
    target.getBoundingClientRect = () => ({ top, bottom: top + height, height }) as DOMRect;
    parent.append(target);

    return target;
  };

  const scrollerOf = (
    parent: Element,
    { top, clientHeight, scrollHeight, scrollTop = 0, scrollLeft = 0 }: Record<string, number>,
    overflowY = "auto"
  ) => {
    const scroller = document.createElement("div");
    scroller.getBoundingClientRect = () => ({ top, bottom: top + clientHeight, height: clientHeight }) as DOMRect;
    define(scroller, { clientTop: 0, clientHeight, scrollHeight, scrollTop, scrollLeft, scrollTo: vi.fn() });
    style(scroller, { overflowY });
    parent.append(scroller);

    return scroller;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    setReducedMotion(false);
    define(document, { scrollingElement: page });
    setPage();
    vi.spyOn(window, "getComputedStyle").mockImplementation(
      (element: Element) =>
        ({
          overflowY: "visible",
          scrollMarginTop: "0px",
          scrollMarginBottom: "0px",
          scrollPaddingTop: "0px",
          scrollPaddingBottom: "0px",
          ...styles.get(element),
        }) as unknown as CSSStyleDeclaration
    );
  });

  afterEach(() => {
    vi.mocked(window.getComputedStyle).mockRestore();
    for (const [element, name, original] of saved.splice(0).reverse()) {
      if (original) Object.defineProperty(element, name, original);
      else delete (element as Overrides)[name];
    }
    styles.clear();
    document.body.replaceChildren();
    vi.useRealTimers();
  });

  it("scrolls the page so that the region's top meets the top of the window, and never calls scrollIntoView", () => {
    const target = placeTarget(document.body, 600, 200);

    revealElement(target, { axis: "vertical", mark: false });

    expect(page.scrollTo).toHaveBeenCalledTimes(1);
    expect(page.scrollTo).toHaveBeenCalledWith({ top: 600, behavior: "smooth" });
    expect(target.scrollIntoView).not.toHaveBeenCalled();
  });

  it("leaves the region's scroll-margin-top above it", () => {
    const target = placeTarget(document.body, 600, 200);
    style(target, { scrollMarginTop: "72px" });

    revealElement(target, { axis: "vertical", block: "start", mark: false });

    expect(page.scrollTo).toHaveBeenCalledWith({ top: 528, behavior: "smooth" });
  });

  it("leaves the page's scroll-padding-top above the region", () => {
    const target = placeTarget(document.body, 600, 200);
    style(page, { scrollPaddingTop: "56px" });

    revealElement(target, { axis: "vertical", block: "start", mark: false });

    expect(page.scrollTo).toHaveBeenCalledWith({ top: 544, behavior: "smooth" });
  });

  it("takes a scroll-padding in percent of the window's height", () => {
    const target = placeTarget(document.body, 600, 200);
    style(page, { scrollPaddingTop: "10%" });

    revealElement(target, { axis: "vertical", block: "start", mark: false });

    expect(page.scrollTo).toHaveBeenCalledWith({ top: 520, behavior: "smooth" });
  });

  it("leaves the page alone for a region in a fixed layer, and scrolls the layer's own list", () => {
    const panel = document.createElement("aside");
    style(panel, { position: "fixed" });
    document.body.append(panel);
    const list = scrollerOf(panel, { top: 100, clientHeight: 300, scrollHeight: 1000 });
    const target = placeTarget(list, 500, 100);

    revealElement(target, { axis: "vertical", block: "start", mark: false });

    expect(list.scrollTo).toHaveBeenCalledWith({ top: 400, behavior: "smooth" });
    expect(page.scrollTo).not.toHaveBeenCalled();
  });

  it("scrolls nothing for a region no longer in the document", () => {
    setPage({ scrollTop: 1500 });
    const target = createTarget();
    target.getBoundingClientRect = () => ({ top: 0, bottom: 0, height: 0 }) as DOMRect;

    revealElement(target, { axis: "vertical", block: "end", mark: false });

    expect(page.scrollTo).not.toHaveBeenCalled();
  });

  it("asks for no horizontal position, whatever inline says", () => {
    const target = placeTarget(document.body, 600, 200);

    revealElement(target, { axis: "vertical", block: "start", inline: "center", mark: false });

    expect(vi.mocked(page.scrollTo).mock.calls[0][0]).not.toHaveProperty("left");
  });

  it("jumps without animation under reduced motion", () => {
    setReducedMotion(true);
    const target = placeTarget(document.body, 600, 200);

    revealElement(target, { axis: "vertical", block: "start", mark: false });

    expect(page.scrollTo).toHaveBeenCalledWith({ top: 600, behavior: "auto" });
  });

  describe("block nearest", () => {
    it("does not scroll a region that is in view", () => {
      const target = placeTarget(document.body, 100, 200);

      revealElement(target, { axis: "vertical", block: "nearest", mark: false });

      expect(page.scrollTo).not.toHaveBeenCalled();
    });

    it("does not scroll a region that covers the view", () => {
      const target = placeTarget(document.body, -50, 950);

      revealElement(target, { axis: "vertical", block: "nearest", mark: false });

      expect(page.scrollTo).not.toHaveBeenCalled();
    });

    it("brings the bottom of a region below the view to the bottom edge, with its scroll-margin-bottom", () => {
      const target = placeTarget(document.body, 700, 300);
      style(target, { scrollMarginBottom: "16px" });

      revealElement(target, { axis: "vertical", block: "nearest", mark: false });

      expect(page.scrollTo).toHaveBeenCalledWith({ top: 216, behavior: "smooth" });
    });

    it("brings the top of a region above the view to the top edge", () => {
      setPage({ scrollTop: 500 });
      const target = placeTarget(document.body, -100, 200);
      style(target, { scrollMarginTop: "72px" });

      revealElement(target, { axis: "vertical", block: "nearest", mark: false });

      expect(page.scrollTo).toHaveBeenCalledWith({ top: 328, behavior: "smooth" });
    });

    it("brings the bottom of a region taller than the view whose top is cut off to the bottom edge", () => {
      setPage({ scrollTop: 1500 });
      const target = placeTarget(document.body, -1000, 1200);

      revealElement(target, { axis: "vertical", block: "nearest", mark: false });

      expect(page.scrollTo).toHaveBeenCalledWith({ top: 900, behavior: "smooth" });
    });

    it("brings the top of a region taller than the view to the top edge", () => {
      const target = placeTarget(document.body, 300, 900);

      revealElement(target, { axis: "vertical", block: "nearest", mark: false });

      expect(page.scrollTo).toHaveBeenCalledWith({ top: 300, behavior: "smooth" });
    });
  });

  it("brings the bottom of the region to the bottom of the window for block end", () => {
    const target = placeTarget(document.body, 1000, 200);

    revealElement(target, { axis: "vertical", block: "end", mark: false });

    expect(page.scrollTo).toHaveBeenCalledWith({ top: 400, behavior: "smooth" });
  });

  it("centres the region for block center", () => {
    const target = placeTarget(document.body, 1000, 200);

    revealElement(target, { axis: "vertical", block: "center", mark: false });

    expect(page.scrollTo).toHaveBeenCalledWith({ top: 700, behavior: "smooth" });
  });

  it("stops at the end of the page", () => {
    setPage({ scrollTop: 2000 });
    const target = placeTarget(document.body, 900, 200);

    revealElement(target, { axis: "vertical", block: "start", mark: false });

    expect(page.scrollTo).toHaveBeenCalledWith({ top: 2200, behavior: "smooth" });
  });

  it("scrolls nothing when the page is already at its end", () => {
    setPage({ scrollTop: 2200 });
    const target = placeTarget(document.body, 900, 200);

    revealElement(target, { axis: "vertical", block: "start", mark: false });

    expect(page.scrollTo).not.toHaveBeenCalled();
  });

  it("makes no move of less than half a pixel", () => {
    const target = placeTarget(document.body, 0.4, 200);

    revealElement(target, { axis: "vertical", block: "start", mark: false });

    expect(page.scrollTo).not.toHaveBeenCalled();
  });

  describe("inside a table that scrolls sideways", () => {
    it("scrolls neither the table nor its scrollLeft when the table only overflows sideways", () => {
      const table = scrollerOf(document.body, { top: 200, clientHeight: 400, scrollHeight: 400, scrollLeft: 300 });
      const target = placeTarget(table, 600, 200);

      revealElement(target, { axis: "vertical", block: "start", inline: "start", mark: false });

      expect(table.scrollTo).not.toHaveBeenCalled();
      expect(table.scrollLeft).toBe(300);
      expect(target.scrollIntoView).not.toHaveBeenCalled();
      expect(page.scrollTo).toHaveBeenCalledWith({ top: 600, behavior: "smooth" });
    });

    it("scrolls neither a container with overflow-y hidden nor its scrollLeft", () => {
      const clip = scrollerOf(
        document.body,
        { top: 100, clientHeight: 300, scrollHeight: 1000, scrollLeft: 120 },
        "hidden"
      );
      const target = placeTarget(clip, 500, 100);

      revealElement(target, { axis: "vertical", block: "start", mark: false });

      expect(clip.scrollTo).not.toHaveBeenCalled();
      expect(clip.scrollLeft).toBe(120);
      expect(page.scrollTo).toHaveBeenCalledWith({ top: 500, behavior: "smooth" });
    });

    it("hands the default axis to scrollIntoView, which may move the table sideways", () => {
      const table = scrollerOf(document.body, { top: 200, clientHeight: 400, scrollHeight: 400 });
      const target = placeTarget(table, 600, 200);

      revealElement(target, { inline: "center", mark: false });

      expect(target.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "start", inline: "center" });
      expect(page.scrollTo).not.toHaveBeenCalled();
    });
  });

  it("does not count a container whose content is one pixel taller as a scroller", () => {
    const box = scrollerOf(document.body, { top: 100, clientHeight: 300, scrollHeight: 301 });
    const target = placeTarget(box, 500, 100);

    revealElement(target, { axis: "vertical", block: "start", mark: false });

    expect(box.scrollTo).not.toHaveBeenCalled();
    expect(page.scrollTo).toHaveBeenCalledWith({ top: 500, behavior: "smooth" });
  });

  it("scrolls a vertical list inside a table that scrolls sideways, never the table", () => {
    const table = scrollerOf(document.body, { top: 100, clientHeight: 600, scrollHeight: 600, scrollLeft: 300 });
    const list = scrollerOf(table, { top: 150, clientHeight: 300, scrollHeight: 1000 });
    const target = placeTarget(list, 500, 100);

    revealElement(target, { axis: "vertical", block: "start", mark: false });

    expect(list.scrollTo).toHaveBeenCalledWith({ top: 350, behavior: "smooth" });
    expect(table.scrollTo).not.toHaveBeenCalled();
    expect(table.scrollLeft).toBe(300);
    expect(page.scrollTo).toHaveBeenCalledWith({ top: 150, behavior: "smooth" });
  });

  describe("inside a vertical scroller", () => {
    it("scrolls the innermost scroller first, then the page by what is left", () => {
      const list = scrollerOf(document.body, { top: 100, clientHeight: 300, scrollHeight: 1000 });
      const target = placeTarget(list, 500, 100);

      revealElement(target, { axis: "vertical", block: "start", mark: false });

      expect(list.scrollTo).toHaveBeenCalledWith({ top: 400, behavior: "smooth" });
      expect(page.scrollTo).toHaveBeenCalledWith({ top: 100, behavior: "smooth" });
    });

    it("leaves the page alone when the scroller alone brings a nearest region into view", () => {
      const list = scrollerOf(document.body, { top: 100, clientHeight: 300, scrollHeight: 1000 });
      const target = placeTarget(list, 450, 100);

      revealElement(target, { axis: "vertical", block: "nearest", mark: false });

      expect(list.scrollTo).toHaveBeenCalledWith({ top: 150, behavior: "smooth" });
      expect(page.scrollTo).not.toHaveBeenCalled();
    });

    it("keeps the scroller's move inside its own range", () => {
      const list = scrollerOf(document.body, { top: 100, clientHeight: 300, scrollHeight: 500, scrollTop: 100 });
      const target = placeTarget(list, 500, 100);

      revealElement(target, { axis: "vertical", block: "start", mark: false });

      expect(list.scrollTo).toHaveBeenCalledWith({ top: 200, behavior: "smooth" });
      expect(page.scrollTo).toHaveBeenCalledWith({ top: 400, behavior: "smooth" });
    });
  });

  it("marks the region as the default axis does", () => {
    const target = placeTarget(document.body, 600, 200);

    revealElement(target, { axis: "vertical" });

    expect([...target.classList]).toEqual(MARK);
    vi.advanceTimersByTime(REVEAL_MARK_MS);
    expect(target.classList.length).toBe(0);
  });

  it("leaves no mark when asked not to", () => {
    const target = placeTarget(document.body, 600, 200);

    revealElement(target, { axis: "vertical", mark: false });

    expect(target.classList.length).toBe(0);
  });
});
