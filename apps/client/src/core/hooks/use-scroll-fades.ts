import * as React from "react";
import { readHorizontalScrollState } from "@/core/utils/horizontal-scroll";
import { useOnScrollLayoutChange } from "./use-on-scroll-layout-change";

/**
 * Fades for a horizontally scrollable `element`. Pass `null` while it is not mounted.
 * Recomputes on scroll and when the element or any of its direct children resizes, so
 * children that are added later or change width are covered.
 */
export function useScrollFades(element: HTMLElement | null) {
  const [showLeftFade, setShowLeftFade] = React.useState(false);
  const [showRightFade, setShowRightFade] = React.useState(false);

  const updateFades = React.useCallback(() => {
    const state = element ? readHorizontalScrollState(element) : null;
    setShowLeftFade(state?.canScrollLeft ?? false);
    setShowRightFade(state?.canScrollRight ?? false);
  }, [element]);

  useOnScrollLayoutChange(element, updateFades);

  return { showLeftFade, showRightFade };
}
