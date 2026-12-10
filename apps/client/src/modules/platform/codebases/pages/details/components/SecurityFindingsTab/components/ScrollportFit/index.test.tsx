import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubResizeObserver, type ResizeObserverStub } from "@/test/utils/resize-observer";
import { ScrollportFit } from ".";

let scrollerWidth = 900;
let observer: ResizeObserverStub;

describe("ScrollportFit", () => {
  // jsdom has no layout: the table scroller reports the width of its visible part, which is what the browser does.
  beforeEach(() => {
    scrollerWidth = 900;
    observer = stubResizeObserver();
    Object.defineProperty(HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get(this: HTMLElement) {
        return this.dataset.slot === "table-container" ? scrollerWidth : 0;
      },
    });
  });

  afterEach(() => {
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
    vi.unstubAllGlobals();
  });

  const renderInScroller = () =>
    render(
      <div data-slot="table-container">
        <div style={{ paddingLeft: "16px" }}>
          <ScrollportFit>
            <span>Fitted</span>
          </ScrollportFit>
        </div>
      </div>
    );

  it("takes the visible width of the table scroller, less the padding of its parent on both sides", () => {
    renderInScroller();

    const fitted = screen.getByText("Fitted").parentElement as HTMLElement;

    expect(fitted.style.width).toBe("868px");
    expect(fitted.style.left).toBe("16px");
    expect(fitted).toHaveClass("sticky");
  });

  it("follows the scroller when its visible width changes", () => {
    renderInScroller();
    scrollerWidth = 700;

    act(() => observer.callbacks.forEach((callback) => callback([], {} as ResizeObserver)));

    expect((screen.getByText("Fitted").parentElement as HTMLElement).style.width).toBe("668px");
  });

  it("leaves the width alone outside a table scroller", () => {
    render(
      <ScrollportFit>
        <span>Loose</span>
      </ScrollportFit>
    );

    expect(screen.getByText("Loose").parentElement?.style.width).toBe("");
  });
});
