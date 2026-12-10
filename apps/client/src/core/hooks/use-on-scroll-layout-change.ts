import * as React from "react";

/**
 * Calls `onChange` once `element` is given (also `null`, so that the caller can reset), on every scroll of the element,
 * when the element or one of its direct children resizes, and when children are added or removed: a new child is
 * observed from then on. Pass a stable `onChange` (`useCallback`): a new one subscribes again and calls at once.
 */
export function useOnScrollLayoutChange(element: HTMLElement | null, onChange: () => void): void {
  React.useEffect(() => {
    onChange();
    if (!element) {
      return;
    }

    // Neither the entries of a resize nor the event of a scroll reach `onChange`.
    const notify = () => onChange();
    const resizeObserver = new ResizeObserver(notify);
    const observeElementAndChildren = () => {
      resizeObserver.disconnect();
      resizeObserver.observe(element);
      Array.from(element.children).forEach((child) => resizeObserver.observe(child));
    };
    const mutationObserver = new MutationObserver(() => {
      observeElementAndChildren();
      notify();
    });

    observeElementAndChildren();
    mutationObserver.observe(element, { childList: true });
    element.addEventListener("scroll", notify, { passive: true });

    return () => {
      element.removeEventListener("scroll", notify);
      mutationObserver.disconnect();
      resizeObserver.disconnect();
    };
  }, [element, onChange]);
}
