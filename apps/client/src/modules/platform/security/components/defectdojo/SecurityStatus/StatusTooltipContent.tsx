import { KeyRound, ShieldAlert } from "lucide-react";
import type { TipLine } from "./types";

const LINE_ICON = { vulnerabilities: ShieldAlert, secrets: KeyRound } as const;

/**
 * The body of a security tooltip: the lines of `statusTooltipLines` in the tooltip's own color, each counts line with
 * the icon of its kind. For a surface that wraps its own link and tooltip around a verdict.
 */
export function StatusTooltipContent({ lines }: { lines: readonly TipLine[] }) {
  return (
    <div className="space-y-0.5 text-xs">
      {lines.map((line, index) => {
        const Icon = line.kind === "plain" ? null : LINE_ICON[line.kind];
        return (
          <p key={`${index}:${line.text}`} className="flex items-start gap-1.5">
            {Icon ? <Icon className="mt-px size-3 shrink-0" aria-hidden /> : null}
            <span>{line.text}</span>
          </p>
        );
      })}
    </div>
  );
}
