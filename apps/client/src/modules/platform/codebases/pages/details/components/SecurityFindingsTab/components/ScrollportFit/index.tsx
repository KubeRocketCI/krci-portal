import React from "react";
import { TABLE_CONTAINER_SELECTOR } from "@/core/components/ui/table/constants";

/**
 * The content of an expanded table row, as wide as the visible part of the nearest table scroller less the padding of
 * its parent on both sides, and stuck to the left edge of that part while the table scrolls sideways: the table is
 * never narrower than its floor, so in a narrow window a row runs past the right edge, and this content stays whole in
 * view. `z-[1]` lifts it over the scroll fades the table draws at its edges.
 */
export function ScrollportFit({ children }: { children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [box, setBox] = React.useState<{ inset: number; width: number } | null>(null);

  React.useLayoutEffect(() => {
    const element = ref.current;
    const scroller = element?.parentElement?.closest<HTMLElement>(TABLE_CONTAINER_SELECTOR);
    if (!element?.parentElement || !scroller) return;

    const inset = Number.parseFloat(getComputedStyle(element.parentElement).paddingLeft) || 0;
    const measure = () => {
      const width = Math.max(scroller.clientWidth - 2 * inset, 0);
      setBox((current) => (current?.width === width ? current : { inset, width }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="sticky z-[1] min-w-0" style={box ? { left: box.inset, width: box.width } : undefined}>
      {children}
    </div>
  );
}
