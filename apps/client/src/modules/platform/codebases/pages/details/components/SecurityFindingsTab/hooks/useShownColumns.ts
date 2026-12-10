import { useElementWidth } from "@/core/hooks/useElementWidth";
import { shownColumns } from "../levels";

/** The ref that measures the section of a level table, and the optional columns its width holds. */
export function useShownColumns() {
  const [sectionRef, sectionWidth] = useElementWidth();
  return [sectionRef, shownColumns(sectionWidth)] as const;
}
