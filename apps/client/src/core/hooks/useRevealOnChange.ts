import { useCallback, useEffect, useRef, useState } from "react";
import { revealElement, type RevealOptions } from "@/core/utils/reveal";

/** A request that no change answers within this time is dropped, so that a later, unrelated change never reveals. */
export const REVEAL_REQUEST_TTL_MS = 2000;

interface RevealRequest<Key> {
  expected: Key;
  at: number;
}

/**
 * For a control whose result appears away from it. `key` is the value the region shows now (the tab in the URL, the
 * selected view), compared with `Object.is`; the control calls `request(expected)` with the value it is about to set,
 * after `isPlainClick`. When `key` equals that value, the region in `targetRef` is revealed in the animation frame
 * after the commit, so the page never scrolls to content that is not there yet; a request for the value already shown
 * reveals in the next frame too. A change of `key` to another value drops the request. `options` go to
 * `revealElement`, with `block: "nearest"` as the default. A layout that changes after that frame (columns a
 * `ResizeObserver` hides by width) is not waited for.
 */
export function useRevealOnChange<
  Key extends string | number | boolean | null | undefined,
  Target extends HTMLElement = HTMLElement,
>(key: Key, options?: RevealOptions) {
  const targetRef = useRef<Target | null>(null);
  const pending = useRef<RevealRequest<Key> | null>(null);
  const [requests, setRequests] = useState(0);
  const latest = useRef({ key, options });

  useEffect(() => {
    latest.current = { key, options };
  });

  useEffect(() => {
    const request = pending.current;
    if (!request) return;
    if (!Object.is(request.expected, key) || Date.now() - request.at > REVEAL_REQUEST_TTL_MS) {
      pending.current = null;
      return;
    }
    // Cleared in the frame, not before it: a cancelled frame (an effect run again) keeps the request.
    const frame = window.requestAnimationFrame(() => {
      pending.current = null;
      const { options: given } = latest.current;
      revealElement(targetRef.current, { ...given, block: given?.block ?? "nearest" });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [key, requests]);

  const request = useCallback((expected: Key) => {
    pending.current = { expected, at: Date.now() };
    // The change of `key` runs the reveal; only a request for the value shown now needs a render of its own.
    if (Object.is(expected, latest.current.key)) setRequests((count) => count + 1);
  }, []);

  return { targetRef, request };
}
