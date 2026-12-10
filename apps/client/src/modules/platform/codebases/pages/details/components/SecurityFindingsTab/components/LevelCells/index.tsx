import type React from "react";
import { ATTENTION_SEVERITIES, hasActiveFindings, type DefectDojoLevel, type SeverityCounts } from "@my-project/shared";
import { TextWithTooltip } from "@/core/components/TextWithTooltip";
import { SecurityStatus } from "@/modules/platform/security/components/defectdojo/SecurityStatus";
import { SeverityCountsRow } from "@/modules/platform/security/components/defectdojo/SeverityCountsRow";
import { CHIP_TOOLTIP_DELAY_MS } from "@/modules/platform/security/components/shared/chip";
import type { ChipLinkTarget } from "@/modules/platform/security/components/shared/chipLink";
import { SeverityBar } from "@/modules/platform/security/components/shared/SeverityBar";

export interface TargetNameProps {
  name: string;
  /** The own-image or third-party mark: it drops under a long name instead of squeezing it to a few letters. */
  mark?: React.ReactNode;
  /** A muted second line: the workload of a container, the scanner of a scan that shares its image. */
  detail?: string | null;
}

/** The name of a row's target, cut to one line with its full text in a tooltip. */
export function TargetName({ name, mark, detail }: TargetNameProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="max-w-full min-w-0">
          <TextWithTooltip text={name} className="font-medium" />
        </span>
        {mark}
      </div>
      {detail && <span className="text-muted-foreground text-xs break-words">{detail}</span>}
    </div>
  );
}

export interface RowStateChipProps {
  state: "noScanData" | "notRunning";
  level: DefectDojoLevel;
  /** What has no scan data: "this branch", "this Environment". */
  subject: string;
}

/** The chip of a row that has no counts: no scan data, or a container that does not run. */
export function RowStateChip({ state, level, subject }: RowStateChipProps) {
  return <SecurityStatus value={{ state }} level={level} subject={subject} delayDuration={CHIP_TOOLTIP_DELAY_MS.row} />;
}

export interface FindingsBarProps {
  level: DefectDojoLevel;
  counts: Readonly<SeverityCounts>;
  /** The largest total among the rows of the table: every bar is drawn on that scale. */
  max: number;
  /** What the row is: the start of the accessible names. */
  caption: string;
  /** Where the Clean chip of a scan without an active finding leads. */
  link: ChipLinkTarget;
}

/** The findings of a row: a thin bar of the five counts, or the Clean chip when none is active. */
export function FindingsBar({ level, counts, max, caption, link }: FindingsBarProps) {
  if (!hasActiveFindings(counts)) {
    return (
      <SecurityStatus
        value={{ state: "clean" }}
        level={level}
        subject={caption}
        caption={caption}
        link={link}
        delayDuration={CHIP_TOOLTIP_DELAY_MS.row}
      />
    );
  }
  return <SeverityBar counts={counts} max={max} caption={caption} delayDuration={CHIP_TOOLTIP_DELAY_MS.row} />;
}

export interface AttentionFiguresProps {
  /** `null`: no counts, dashes. */
  counts: Readonly<SeverityCounts> | null;
  /** What the figures count, the name of their group. */
  label: string;
  /** Where a figure above 0 leads; a muted 0 and a dash are no links. */
  link?: ChipLinkTarget;
  /** After the figures: the secrets chip of a container. */
  children?: React.ReactNode;
}

/** The Critical and High figures of a row, "C 1 H 2", each a link where it is above 0. */
export function AttentionFigures({ counts, label, link, children }: AttentionFiguresProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <SeverityCountsRow
        counts={counts}
        label={label}
        only={ATTENTION_SEVERITIES}
        linkFor={link ? () => link : undefined}
      />
      {children}
    </div>
  );
}
