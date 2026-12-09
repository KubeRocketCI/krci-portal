import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REVEAL_REQUEST_TTL_MS, useRevealOnChange } from "./useRevealOnChange";

const createTarget = () => {
  const element = document.createElement("section");
  element.scrollIntoView = vi.fn();

  return element;
};

/** Fake timers drive `requestAnimationFrame`: the frame the reveal waits for runs within the next 16 ms. */
const flushFrame = () => act(() => vi.advanceTimersByTime(20));

describe("useRevealOnChange", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("reveals after the key has become the requested value, not before", () => {
    const target = createTarget();
    const { result, rerender } = renderHook(({ key }) => useRevealOnChange<string>(key), {
      initialProps: { key: "namespaces" },
    });
    result.current.targetRef.current = target;

    act(() => result.current.request("codebases"));
    flushFrame();
    expect(target.scrollIntoView).not.toHaveBeenCalled();

    rerender({ key: "codebases" });
    expect(target.scrollIntoView).not.toHaveBeenCalled();
    flushFrame();
    expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("reveals the nearest edge by default", () => {
    const target = createTarget();
    const { result } = renderHook(() => useRevealOnChange<string>("a"));
    result.current.targetRef.current = target;

    act(() => result.current.request("a"));
    flushFrame();

    expect(target.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "nearest", inline: "nearest" });
  });

  it("keeps the nearest default when other options are given", () => {
    const target = createTarget();
    const { result } = renderHook(() => useRevealOnChange<string>("a", { inline: "center", mark: false }));
    result.current.targetRef.current = target;

    act(() => result.current.request("a"));
    flushFrame();

    expect(target.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "nearest", inline: "center" });
    expect(target.classList.length).toBe(0);
  });

  it("keeps the nearest default when an option leaves block undefined", () => {
    const target = createTarget();
    const { result } = renderHook(() => useRevealOnChange<string>("a", { block: undefined, inline: "center" }));
    result.current.targetRef.current = target;

    act(() => result.current.request("a"));
    flushFrame();

    expect(target.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "nearest", inline: "center" });
  });

  it("passes its options on to the reveal", () => {
    const target = createTarget();
    const { result } = renderHook(() => useRevealOnChange<string>("a", { block: "start" }));
    result.current.targetRef.current = target;

    act(() => result.current.request("a"));
    flushFrame();

    expect(target.scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "start", inline: "nearest" });
    expect(target.classList).toContain("ring-2");
  });

  it("reveals at once when the region already shows the requested value", () => {
    const target = createTarget();
    const { result } = renderHook(() => useRevealOnChange<string>("codebases"));
    result.current.targetRef.current = target;

    act(() => result.current.request("codebases"));
    flushFrame();

    expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("reveals once per request", () => {
    const target = createTarget();
    const { result, rerender } = renderHook(({ key }) => useRevealOnChange<string>(key), {
      initialProps: { key: "a" },
    });
    result.current.targetRef.current = target;

    act(() => result.current.request("b"));
    rerender({ key: "b" });
    flushFrame();
    rerender({ key: "a" });
    rerender({ key: "b" });
    flushFrame();

    expect(target.scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("drops a request that no change answers within the time limit", () => {
    const target = createTarget();
    const { result, rerender } = renderHook(({ key }) => useRevealOnChange<string>(key), {
      initialProps: { key: "a" },
    });
    result.current.targetRef.current = target;

    act(() => result.current.request("b"));
    act(() => vi.advanceTimersByTime(REVEAL_REQUEST_TTL_MS + 1));
    rerender({ key: "b" });
    flushFrame();

    expect(target.scrollIntoView).not.toHaveBeenCalled();
  });

  it("drops a request when the key moves to another value first, so a later return reveals nothing", () => {
    const target = createTarget();
    const { result, rerender } = renderHook(({ key }) => useRevealOnChange<string>(key), {
      initialProps: { key: "a" },
    });
    result.current.targetRef.current = target;

    act(() => result.current.request("b"));
    rerender({ key: "c" });
    flushFrame();
    rerender({ key: "b" });
    flushFrame();

    expect(target.scrollIntoView).not.toHaveBeenCalled();
  });

  it("does nothing while the region is not mounted", () => {
    const { result } = renderHook(() => useRevealOnChange<string>("a"));

    expect(() => {
      act(() => result.current.request("a"));
      flushFrame();
    }).not.toThrow();
  });
});
