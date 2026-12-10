import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubResizeObserver, type ResizeObserverStub } from "@/test/utils/resize-observer";
import { useElementWidth } from "./useElementWidth";

/** An element whose layout width is `width`, as `offsetWidth` reports it. */
function elementOf(width: number): HTMLElement {
  const element = document.createElement("section");
  Object.defineProperty(element, "offsetWidth", { configurable: true, get: () => width });
  return element;
}

function resize(stub: ResizeObserverStub, element: HTMLElement, width: number) {
  Object.defineProperty(element, "offsetWidth", { configurable: true, get: () => width });
  act(() => stub.callbacks.at(-1)?.([], {} as ResizeObserver));
}

describe("useElementWidth", () => {
  let stub: ResizeObserverStub;

  beforeEach(() => {
    stub = stubResizeObserver();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is 0 until an element is set", () => {
    const { result } = renderHook(() => useElementWidth<HTMLElement>());

    expect(result.current[1]).toBe(0);
  });

  it("measures an element when it is set, also one that mounts later, and follows its resizes", () => {
    const { result } = renderHook(() => useElementWidth<HTMLElement>());
    const element = elementOf(792);

    act(() => {
      result.current[0](element);
    });
    expect(result.current[1]).toBe(792);
    expect(stub.observed).toEqual([element]);

    resize(stub, element, 926);
    expect(result.current[1]).toBe(926);
  });

  it("stops observing when the element goes", () => {
    const { result } = renderHook(() => useElementWidth<HTMLElement>());
    let cleanup: (() => void) | void = undefined;

    act(() => {
      cleanup = result.current[0](elementOf(400));
    });
    act(() => (cleanup as unknown as () => void)());

    expect(stub.disconnect).toHaveBeenCalledTimes(1);
  });
});
