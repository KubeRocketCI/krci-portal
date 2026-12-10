import { useCallback, useState } from "react";

/**
 * The layout width of the element the returned ref is set on, followed while it changes; 0 until it is measured. An
 * element that mounts later is measured when it mounts. It reads `offsetWidth`, which ignores transforms: the bounding
 * box would keep the scaled size of an opening dialog, because a resize observer does not fire when a transform ends.
 */
export function useElementWidth<Target extends HTMLElement = HTMLDivElement>() {
  const [width, setWidth] = useState(0);
  const ref = useCallback((element: Target | null) => {
    if (!element) return;
    const measure = () => setWidth(element.offsetWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [ref, width] as const;
}
