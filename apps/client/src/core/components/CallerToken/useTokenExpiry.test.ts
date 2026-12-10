import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTokenExpiry } from "./useTokenExpiry";

const T0 = 2_000_000_000_000;

describe("useTokenExpiry", () => {
  afterEach(() => vi.useRealTimers());

  it("is expired on the first render when the data arrives after the exp", () => {
    vi.useFakeTimers({ now: T0 });
    const { result, rerender } = renderHook(({ expiresAt }) => useTokenExpiry(expiresAt), {
      initialProps: { expiresAt: null as number | null },
    });

    vi.setSystemTime(T0 + 2_000);
    rerender({ expiresAt: T0 + 1_000 });

    expect(result.current.state).toBe("expired");
  });

  it("is expired on the first render when a new token arrives after the exp", () => {
    vi.useFakeTimers({ now: T0 });
    const { result, rerender } = renderHook(({ expiresAt }) => useTokenExpiry(expiresAt), {
      initialProps: { expiresAt: (T0 + 60_000) as number | null },
    });

    vi.setSystemTime(T0 + 30_500);
    rerender({ expiresAt: T0 + 30_000 });

    expect(result.current.state).toBe("expired");
  });

  it("turns to expired at the exp and then stops the clock", async () => {
    vi.useFakeTimers({ now: T0 });
    const { result } = renderHook(() => useTokenExpiry(T0 + 2_500));
    expect(result.current.state).toBe("valid");

    await act(() => vi.advanceTimersByTimeAsync(3_000));

    expect(result.current.state).toBe("expired");
    expect(vi.getTimerCount()).toBe(0);
  });
});
