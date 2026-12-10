import React from "react";
import { DEFECTDOJO_LEVELS, type DefectDojoLevel } from "@my-project/shared";
import { Card } from "@/core/components/ui/card";
import { cn } from "@/core/utils/classname";
import { LEVEL_META } from "@/modules/platform/security/components/defectdojo/constants";
import { noScanSentence } from "@/modules/platform/security/components/defectdojo/copy";
import { SecurityStatus } from "@/modules/platform/security/components/defectdojo/SecurityStatus";
import { PLAIN_CHIP_LINKS_CLASS, type ChipLinkTarget } from "@/modules/platform/security/components/shared/chipLink";
import type { LevelVerdict } from "../../levels";
import { levelTableId } from "../../utils";
import { revealLevelTable } from "./revealLevelTable";

const SUBJECT = "this project";

function levelTableLink(level: DefectDojoLevel, codebaseName: string): ChipLinkTarget {
  const tableId = levelTableId(level);
  return {
    linkLabel: `${LEVEL_META[level].label} scans of ${codebaseName}`,
    render: (anchor) => <a href={`#${tableId}`} onClick={(event) => revealLevelTable(event, tableId)} {...anchor} />,
  };
}

interface LevelCardProps {
  level: DefectDojoLevel;
  verdict: LevelVerdict;
  codebaseName: string;
}

function LevelCard({ level, verdict, codebaseName }: LevelCardProps) {
  const { icon: Icon, label } = LEVEL_META[level];
  const titleId = React.useId();
  const noScanData = verdict.value.state === "noScanData";

  return (
    <div className="@container min-w-0">
      <Card role="group" aria-labelledby={titleId} className="h-full min-w-0 p-4" data-testid={`level-card-${level}`}>
        <div className="flex min-w-0 flex-col gap-3 @lg:flex-row @lg:items-center @lg:justify-between @lg:gap-6">
          <span id={titleId} className="text-foreground flex items-center gap-2 font-semibold">
            <Icon className="size-4 shrink-0" aria-hidden />
            {label}
          </span>
          <div className="flex min-w-0 flex-col items-start gap-1 @lg:items-end">
            <SecurityStatus
              value={verdict.value}
              caption={verdict.covers}
              level={level}
              subject={SUBJECT}
              size="md"
              showDate
              whereByKind={verdict.whereByKind}
              extraLines={verdict.extraLines}
              link={levelTableLink(level, codebaseName)}
              tooltip={noScanData ? false : undefined}
            />
            <p className="text-muted-foreground text-xs @lg:text-right" aria-hidden>
              {verdict.covers}
            </p>
            {noScanData && (
              <p className="text-muted-foreground text-xs @lg:text-right">{noScanSentence(level, SUBJECT)}</p>
            )}
          </div>
        </div>
      </Card>
    </div>
  );
}

export interface LevelCardsProps {
  verdicts: Record<DefectDojoLevel, LevelVerdict>;
  codebaseName: string;
}

export function LevelCards({ verdicts, codebaseName }: LevelCardsProps) {
  return (
    <div className={cn("grid gap-4 lg:grid-cols-3", PLAIN_CHIP_LINKS_CLASS)}>
      {DEFECTDOJO_LEVELS.map((level) => (
        <LevelCard key={level} level={level} verdict={verdicts[level]} codebaseName={codebaseName} />
      ))}
    </div>
  );
}
