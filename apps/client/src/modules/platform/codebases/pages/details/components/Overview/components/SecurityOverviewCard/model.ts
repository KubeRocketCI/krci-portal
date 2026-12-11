import type { CodebaseSecurityLine, DefectDojoLevel } from "@my-project/shared";
import {
  levelVerdicts,
  type LevelVerdict,
} from "@/modules/platform/security/components/defectdojo/SecurityStatus/levelVerdicts";
import {
  statusWithoutData,
  type FindingsAnswer,
} from "@/modules/platform/security/components/defectdojo/SecurityStatus/statusWithoutData";
import type { SecurityStatusValue } from "@/modules/platform/security/components/defectdojo/SecurityStatus/types";

export type SecurityCardModel =
  | { kind: "levels"; verdicts: Record<DefectDojoLevel, LevelVerdict> }
  | { kind: "loading" }
  | { kind: "state"; value: SecurityStatusValue };

/**
 * What the card shows for the answer of `getCodebaseSecurityLine`: the verdicts of the level cards of the "Security
 * Findings" tab, skeletons until the first answer, or one state of the whole card.
 */
export function securityCardModel({ data, error }: FindingsAnswer<CodebaseSecurityLine>): SecurityCardModel {
  if (data?.state === "data") {
    return { kind: "levels", verdicts: levelVerdicts(data) };
  }
  const value = statusWithoutData(data, error);
  return value.state === "loading" ? { kind: "loading" } : { kind: "state", value };
}
