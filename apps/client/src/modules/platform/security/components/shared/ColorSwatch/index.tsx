import { cn } from "@/core/utils/classname";

interface ColorSwatchProps {
  /** A CSS color: a severity token of `SEVERITY_COLORS`, or a status or chart color that has no class. */
  color: string;
  className?: string;
}

/** A mark in a color beside the word or figure it keys: the text carries the meaning, so the mark is hidden. */
export function ColorSwatch({ color, className }: ColorSwatchProps) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2.5 shrink-0 rounded-sm", className)}
      style={{ backgroundColor: color }}
    />
  );
}
