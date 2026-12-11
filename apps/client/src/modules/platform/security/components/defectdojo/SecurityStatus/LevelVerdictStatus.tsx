import type { DefectDojoLevel } from "@my-project/shared";
import { PROJECT_SUBJECT } from "../copy";
import { SecurityStatus, type SecurityStatusProps } from ".";
import type { LevelVerdict } from "./levelVerdicts";

export interface LevelVerdictStatusProps extends Pick<
  SecurityStatusProps,
  "caption" | "link" | "tooltip" | "className"
> {
  level: DefectDojoLevel;
  verdict: LevelVerdict;
}

/** The status element of a level of a project, as its level card and its Overview card draw it. */
export function LevelVerdictStatus({ level, verdict, ...rest }: LevelVerdictStatusProps) {
  return (
    <SecurityStatus
      value={verdict.value}
      level={level}
      subject={PROJECT_SUBJECT}
      size="md"
      showDate
      whereByKind={verdict.whereByKind}
      extraLines={verdict.extraLines}
      {...rest}
    />
  );
}
