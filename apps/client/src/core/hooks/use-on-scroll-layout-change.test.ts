import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { stubResizeObserver } from "@/test/utils/resize-observer";
import { useOnScrollLayoutChange } from "./use-on-scroll-layout-change";

let resizeObserver: ReturnType<typeof stubResizeObserver>;

function createRow() {
  const row = document.createElement("div");
  const first = document.createElement("div");
  const second = document.createElement("div");
  row.append(first, second);

  return { row, first, second };
}

const renderLayout = (element: HTMLElement | null, onChange: () => void) =>
  renderHook(({ el, callback }) => useOnScrollLayoutChange(el, callback), {
    initialProps: { el: element, callback: onChange },
  });

describe("useOnScrollLayoutChange", () => {
  beforeEach(() => {
    resizeObserver = stubResizeObserver();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls back at once, also without an element, so that the caller can reset", () => {
    const onChange = vi.fn();

    renderLayout(null, onChange);

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(resizeObserver.observed).toEqual([]);
  });

  it("observes the element and its direct children", () => {
    const { row, first, second } = createRow();

    renderLayout(row, vi.fn());

    expect(resizeObserver.observed).toEqual([row, first, second]);
  });

  it("observes a child added after mount, and calls back", async () => {
    const { row } = createRow();
    const onChange = vi.fn();
    renderLayout(row, onChange);
    onChange.mockClear();
    const third = document.createElement("div");

    await act(async () => {
      row.appendChild(third);
    });

    expect(resizeObserver.observed).toContain(third);
    expect(onChange).toHaveBeenCalled();
  });

  it("calls back when a child is removed", async () => {
    const { row, second } = createRow();
    const onChange = vi.fn();
    renderLayout(row, onChange);
    onChange.mockClear();

    await act(async () => {
      second.remove();
    });

    expect(onChange).toHaveBeenCalled();
  });

  it("calls back on a scroll of the element and on a resize, with no argument", () => {
    const { row } = createRow();
    const onChange = vi.fn();
    renderLayout(row, onChange);
    onChange.mockClear();

    row.dispatchEvent(new Event("scroll"));
    resizeObserver.callbacks[0]([], {} as ResizeObserver);

    expect(onChange.mock.calls).toEqual([[], []]);
  });

  it("subscribes again for a new callback, and drops the old one", () => {
    const { row } = createRow();
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = renderLayout(row, first);

    rerender({ el: row, callback: second });
    first.mockClear();
    row.dispatchEvent(new Event("scroll"));

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(2);
  });

  it("stops on unmount: no resize, mutation or scroll calls back", async () => {
    const { row } = createRow();
    const onChange = vi.fn();
    const { unmount } = renderLayout(row, onChange);
    // The hook disconnects once at mount, before it observes: only the call of the cleanup counts.
    resizeObserver.disconnect.mockClear();

    unmount();
    onChange.mockClear();
    row.dispatchEvent(new Event("scroll"));
    await act(async () => {
      row.appendChild(document.createElement("div"));
    });

    expect(resizeObserver.disconnect).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});
