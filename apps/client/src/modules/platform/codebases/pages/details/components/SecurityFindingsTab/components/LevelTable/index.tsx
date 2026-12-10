import type React from "react";
import type { DefectDojoLevel } from "@my-project/shared";
import { Card } from "@/core/components/ui/card";
import { REVEAL_SCROLL_MARGIN_CLASS } from "@/core/utils/reveal";
import { cn } from "@/core/utils/classname";
import { LEVEL_META } from "@/modules/platform/security/components/defectdojo/constants";
import { levelTableId } from "../../utils";

export interface LevelTableProps {
  level: DefectDojoLevel;
  /** At the right end of the heading line: "Default branch main". */
  aside?: string;
  children: React.ReactNode;
}

/** The card of a level's table: the target of the level card's link (`levelTableId`). */
export function LevelTable({ level, aside, children }: LevelTableProps) {
  const { icon: Icon, label } = LEVEL_META[level];

  return (
    <Card
      id={levelTableId(level)}
      tabIndex={-1}
      className={cn("space-y-4 p-6 outline-none", REVEAL_SCROLL_MARGIN_CLASS)}
      data-testid={`level-table-${level}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 className="text-foreground flex items-center gap-2 text-xl font-semibold">
          <Icon className="size-5 shrink-0" aria-hidden />
          {label}
        </h3>
        {aside && <span className="text-muted-foreground text-sm">{aside}</span>}
      </div>
      {children}
    </Card>
  );
}
