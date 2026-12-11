import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Tab } from "@/core/providers/Tabs/components/Tabs/types";
import { setReducedMotion } from "@/test/utils/reduced-motion";
import { TabBar } from "./index";
import { EDGE_SCROLL_DELAY_MS } from "./constants";

const TAB_WIDTH = 200;
const ROW_WIDTH = 300;

const buildTabs = (onClick = vi.fn()): Tab[] => [
  { id: "a", label: "Tab A", component: null, onClick },
  { id: "b", label: "Tab B", component: null },
  { id: "c", label: "Tab C", component: null },
];

describe("TabBar", () => {
  let scrollLeft: number;
  let contentWidth: number;
  let frames: FrameRequestCallback[];
  let scrollTo: ReturnType<typeof vi.fn>;

  const getRow = () => screen.getByRole("tablist");

  const getFades = () => {
    const [left, right] = Array.from(getRow().parentElement!.querySelectorAll('[aria-hidden="true"]'));

    return { left, right };
  };

  const movePointer = (clientX: number, pointerType = "mouse") => {
    const event = new MouseEvent("pointermove", { clientX, bubbles: true });
    Object.defineProperty(event, "pointerType", { value: pointerType });
    act(() => {
      getRow().dispatchEvent(event);
    });
  };

  const leaveRow = () =>
    act(() => {
      getRow().dispatchEvent(new Event("pointerleave"));
    });

  const runFrame = (timestamp: number) => {
    const frame = frames.shift();
    act(() => frame?.(timestamp));
  };

  const renderTabBar = (activeIndex = 0, onChange = vi.fn(), tabs = buildTabs()) =>
    render(<TabBar tabs={tabs} activeIndex={activeIndex} onChange={onChange} />);

  beforeEach(() => {
    scrollLeft = 0;
    contentWidth = 3 * TAB_WIDTH;
    frames = [];
    scrollTo = vi.fn();

    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => ROW_WIDTH);
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(() => contentWidth);
    vi.spyOn(HTMLElement.prototype, "scrollLeft", "get").mockImplementation(() => scrollLeft);
    vi.spyOn(HTMLElement.prototype, "scrollLeft", "set").mockImplementation((value: number) => {
      scrollLeft = value;
    });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.tagName !== "BUTTON") {
        return { left: 0, right: ROW_WIDTH, width: ROW_WIDTH } as DOMRect;
      }

      const left = Array.from(this.parentElement!.children).indexOf(this) * TAB_WIDTH - scrollLeft;

      return { left, right: left + TAB_WIDTH, width: TAB_WIDTH } as DOMRect;
    });
    Object.defineProperty(HTMLElement.prototype, "scrollTo", { value: scrollTo, configurable: true });
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
    vi.stubGlobal("cancelAnimationFrame", () => {
      frames = [];
    });
    vi.mocked(Element.prototype.scrollIntoView).mockClear();
    setReducedMotion(false);
  });

  afterEach(() => {
    delete (HTMLElement.prototype as Partial<HTMLElement>).scrollTo;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe("tabs", () => {
    it("marks the active tab", () => {
      renderTabBar(1);

      expect(screen.getByRole("tab", { selected: true })).toHaveAccessibleName("Tab B");
      expect(screen.getByRole("tab", { name: "Tab B" })).toHaveClass("text-blue-700");
      expect(screen.getByRole("tab", { name: "Tab A" })).toHaveAttribute("aria-selected", "false");
      expect(screen.getByRole("tab", { name: "Tab A" })).not.toHaveClass("text-blue-700");
    });

    it("puts the tabs in a tablist that carries the tour anchor", () => {
      render(<TabBar tabs={buildTabs()} activeIndex={0} onChange={vi.fn()} dataTour="project-tabs" />);

      const tablist = screen.getByRole("tablist");

      expect(within(tablist).getAllByRole("tab")).toHaveLength(3);
      expect(tablist).toHaveAttribute("data-tour", "project-tabs");
    });

    it("points each tab at the panel of the shared id prefix", () => {
      render(<TabBar tabs={buildTabs()} activeIndex={0} onChange={vi.fn()} idPrefix="p" />);

      expect(screen.getByRole("tab", { name: "Tab B" })).toHaveAttribute("id", "p-tab-1");
      expect(screen.getByRole("tab", { name: "Tab B" })).toHaveAttribute("aria-controls", "p-panel-1");
    });

    it("points each tab at one shared panel", () => {
      render(<TabBar tabs={buildTabs()} activeIndex={0} onChange={vi.fn()} idPrefix="p" panelId="table" />);

      for (const tab of screen.getAllByRole("tab")) {
        expect(tab).toHaveAttribute("aria-controls", "table");
      }
    });

    it("sets no aria-controls with no panels", () => {
      renderTabBar();

      for (const tab of screen.getAllByRole("tab")) {
        expect(tab).not.toHaveAttribute("aria-controls");
      }
    });

    it("names the tablist", () => {
      render(<TabBar tabs={buildTabs()} activeIndex={0} onChange={vi.fn()} aria-label="Issue type" />);

      expect(screen.getByRole("tablist", { name: "Issue type" })).toBeInTheDocument();
    });

    it("gives two bars with no id prefix distinct ids", () => {
      render(
        <>
          <TabBar tabs={buildTabs()} activeIndex={0} onChange={vi.fn()} />
          <TabBar tabs={buildTabs()} activeIndex={0} onChange={vi.fn()} />
        </>
      );

      const ids = screen.getAllByRole("tab").map((tab) => tab.id);

      expect(ids.every(Boolean)).toBe(true);
      expect(new Set(ids).size).toBe(ids.length);
    });

    it("calls the tab's own handler, then reports the index", async () => {
      const calls: string[] = [];
      const onChange = vi.fn(() => calls.push("onChange"));
      renderTabBar(1, onChange, buildTabs(vi.fn(() => calls.push("tab"))));

      await userEvent.click(screen.getByRole("tab", { name: "Tab A" }));

      expect(onChange).toHaveBeenCalledWith(0);
      expect(calls).toEqual(["tab", "onChange"]);
    });
  });

  describe("keyboard", () => {
    const tab = (name: string) => screen.getByRole("tab", { name });

    const focusTab = (name: string) => act(() => tab(name).focus());

    it("keeps only the active tab in the tab order", async () => {
      render(
        <>
          <TabBar tabs={buildTabs()} activeIndex={1} onChange={vi.fn()} />
          <button type="button">After</button>
        </>
      );

      await userEvent.tab();
      expect(tab("Tab B")).toHaveFocus();

      await userEvent.tab();
      expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
    });

    it("keeps the first tab in the tab order when the active index is out of range", () => {
      renderTabBar(-1);

      expect(tab("Tab A")).toHaveAttribute("tabindex", "0");
      expect(tab("Tab B")).toHaveAttribute("tabindex", "-1");
    });

    it("moves focus with the arrow keys and wraps at both ends, without a change of tab", async () => {
      const onChange = vi.fn();
      renderTabBar(0, onChange);
      focusTab("Tab A");

      await userEvent.keyboard("{ArrowRight}");
      expect(tab("Tab B")).toHaveFocus();

      await userEvent.keyboard("{ArrowRight}{ArrowRight}");
      expect(tab("Tab A")).toHaveFocus();

      await userEvent.keyboard("{ArrowLeft}");
      expect(tab("Tab C")).toHaveFocus();

      expect(onChange).not.toHaveBeenCalled();
      expect(tab("Tab A")).toHaveAttribute("aria-selected", "true");
    });

    it("moves focus to the first and the last tab with Home and End", async () => {
      renderTabBar(1);
      focusTab("Tab B");

      await userEvent.keyboard("{End}");
      expect(tab("Tab C")).toHaveFocus();

      await userEvent.keyboard("{Home}");
      expect(tab("Tab A")).toHaveFocus();
    });

    it("ignores an arrow key with a modifier", async () => {
      renderTabBar(1);
      focusTab("Tab B");

      await userEvent.keyboard("{Alt>}{ArrowLeft}{/Alt}");

      expect(tab("Tab B")).toHaveFocus();
    });

    it.each([
      ["Enter", "{Enter}"],
      ["Space", " "],
    ])("opens the focused tab with %s", async (_key, keys) => {
      const calls: string[] = [];
      renderTabBar(
        1,
        vi.fn((idx: number) => calls.push(`onChange:${idx}`)),
        buildTabs(vi.fn(() => calls.push("tab")))
      );
      focusTab("Tab B");

      await userEvent.keyboard("{ArrowLeft}");
      await userEvent.keyboard(keys);

      expect(calls).toEqual(["tab", "onChange:0"]);
    });

    it("reveals a tab focused by an arrow key in the row only", async () => {
      const focus = vi.spyOn(HTMLElement.prototype, "focus");
      renderTabBar(0);
      focusTab("Tab A");

      await userEvent.keyboard("{End}");

      expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ left: contentWidth - ROW_WIDTH, behavior: "auto" });
      expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    });

    describe("disabled tab", () => {
      const buildDisabledTabs = (onClick = vi.fn()): Tab[] =>
        buildTabs().map((item) => (item.id === "b" ? { ...item, disabled: true, onClick } : item));

      it("is marked, stays focusable and is reached by the arrow keys", async () => {
        renderTabBar(0, vi.fn(), buildDisabledTabs());
        focusTab("Tab A");

        await userEvent.keyboard("{ArrowRight}");

        expect(tab("Tab B")).toHaveFocus();
        expect(tab("Tab B")).toHaveAttribute("aria-disabled", "true");
        expect(tab("Tab B")).not.toBeDisabled();
        expect(tab("Tab A")).not.toHaveAttribute("aria-disabled");
      });

      it("ignores a click, Enter and Space", async () => {
        const onClick = vi.fn();
        const onChange = vi.fn();
        renderTabBar(0, onChange, buildDisabledTabs(onClick));

        await userEvent.click(tab("Tab B"));
        await userEvent.keyboard("{Enter} ");

        expect(onClick).not.toHaveBeenCalled();
        expect(onChange).not.toHaveBeenCalled();
      });
    });
  });

  describe("fades", () => {
    it("shows only the fade of the side that can scroll", () => {
      renderTabBar();
      const { left, right } = getFades();

      expect(left).toHaveClass("opacity-0");
      expect(right).toHaveClass("opacity-100");

      scrollLeft = contentWidth - ROW_WIDTH;
      act(() => {
        getRow().dispatchEvent(new Event("scroll"));
      });

      expect(left).toHaveClass("opacity-100");
      expect(right).toHaveClass("opacity-0");
    });

    it("shows no fades when the tabs fit", () => {
      contentWidth = ROW_WIDTH;
      renderTabBar();
      const { left, right } = getFades();

      expect(left).toHaveClass("opacity-0");
      expect(right).toHaveClass("opacity-0");
    });
  });

  describe("edge auto-scroll", () => {
    it("scrolls only after the mouse dwells in the edge zone", () => {
      renderTabBar();

      movePointer(ROW_WIDTH);
      runFrame(0);
      runFrame(EDGE_SCROLL_DELAY_MS - 1);
      expect(scrollLeft).toBe(0);

      runFrame(EDGE_SCROLL_DELAY_MS + 15);
      expect(scrollLeft).toBe(10);
    });

    it("does not scroll when the mouse passes through the zone", () => {
      renderTabBar();

      movePointer(ROW_WIDTH);
      runFrame(0);
      movePointer(ROW_WIDTH / 2);
      runFrame(100);
      movePointer(ROW_WIDTH);
      runFrame(200);
      runFrame(EDGE_SCROLL_DELAY_MS + 100);

      expect(scrollLeft).toBe(0);
    });

    it("stops after the mouse leaves the row", () => {
      renderTabBar();

      movePointer(ROW_WIDTH);
      runFrame(0);
      leaveRow();

      expect(frames).toHaveLength(0);
    });

    it("scrolls left from the left edge", () => {
      scrollLeft = 200;
      renderTabBar();

      movePointer(0);
      runFrame(0);
      runFrame(EDGE_SCROLL_DELAY_MS - 1);
      runFrame(EDGE_SCROLL_DELAY_MS + 15);

      expect(scrollLeft).toBe(190);
    });

    it("does not scroll towards an edge that is already reached", () => {
      renderTabBar();

      movePointer(0);

      expect(frames).toHaveLength(0);
    });

    it("ignores touch input", () => {
      renderTabBar();

      movePointer(ROW_WIDTH, "touch");

      expect(frames).toHaveLength(0);
    });

    it("does not scroll when the tabs fit", () => {
      contentWidth = ROW_WIDTH;
      renderTabBar();

      movePointer(ROW_WIDTH);

      expect(frames).toHaveLength(0);
    });

    it("is off under reduced motion", () => {
      setReducedMotion(true);
      renderTabBar();

      movePointer(ROW_WIDTH);

      expect(frames).toHaveLength(0);
    });
  });

  describe("active tab", () => {
    it("is revealed instantly on mount", () => {
      renderTabBar(2);

      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ left: contentWidth - ROW_WIDTH, behavior: "auto" });
    });

    it("is revealed smoothly when it changes", () => {
      const tabs = buildTabs();
      const { rerender } = renderTabBar(0, vi.fn(), tabs);
      expect(scrollTo).not.toHaveBeenCalled();

      rerender(<TabBar tabs={tabs} activeIndex={2} onChange={vi.fn()} />);

      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ left: contentWidth - ROW_WIDTH, behavior: "smooth" });
    });

    it("is revealed instantly under reduced motion", () => {
      setReducedMotion(true);
      const tabs = buildTabs();
      const { rerender } = renderTabBar(0, vi.fn(), tabs);

      rerender(<TabBar tabs={tabs} activeIndex={2} onChange={vi.fn()} />);

      expect(scrollTo).toHaveBeenCalledWith({ left: contentWidth - ROW_WIDTH, behavior: "auto" });
    });

    it("does not scroll when the tabs fit", () => {
      contentWidth = ROW_WIDTH;
      renderTabBar(2);

      expect(scrollTo).not.toHaveBeenCalled();
    });

    it("reveals a focused tab instantly", () => {
      renderTabBar();

      act(() => screen.getByRole("tab", { name: "Tab C" }).focus());

      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ left: contentWidth - ROW_WIDTH, behavior: "auto" });
    });

    it("does not move a tab focused by a pointer press until the press ends", () => {
      renderTabBar();
      const tab = screen.getByRole("tab", { name: "Tab C" });

      act(() => {
        tab.dispatchEvent(new Event("pointerdown", { bubbles: true }));
        tab.focus();
      });
      expect(scrollTo).not.toHaveBeenCalled();

      act(() => {
        window.dispatchEvent(new Event("pointerup"));
        tab.blur();
        tab.focus();
      });
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ left: contentWidth - ROW_WIDTH, behavior: "auto" });
    });

    it("activates a partly hidden tab on click", async () => {
      const onChange = vi.fn();
      renderTabBar(0, onChange);

      await userEvent.click(screen.getByRole("tab", { name: "Tab C" }));

      expect(onChange).toHaveBeenCalledWith(2);
      expect(scrollTo).not.toHaveBeenCalled();
    });

    it("does not scroll for a focused tab that is already in view", () => {
      renderTabBar();

      act(() => screen.getByRole("tab", { name: "Tab A" }).focus());

      expect(scrollTo).not.toHaveBeenCalled();
    });

    it("never scrolls the page", () => {
      renderTabBar(2);

      expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    });
  });
});
