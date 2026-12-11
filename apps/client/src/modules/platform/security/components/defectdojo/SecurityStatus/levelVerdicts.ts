import { scanLevelVerdict, type DefectDojoLevel, type SecurityLineLevels } from "@my-project/shared";
import { projectRuntimeStatus, type ProjectRuntimeStatus } from "./projectRuntime";
import { toSecurityStatus } from "./toSecurityStatus";

/** The verdict of a level has the shape of the Runtime one: Code and Image leave its Runtime fields out. */
export type LevelVerdict = ProjectRuntimeStatus;

/**
 * The verdict of each level of a project: Code from the vulnerabilities scan and the secrets scan of its default
 * branch, Image from its most severe scan, Runtime from the most severe container of every Environment. Takes the
 * `levels` of `getCodebaseFindings` or of `getCodebaseSecurityLine`.
 */
export function levelVerdicts({ levels }: { levels: SecurityLineLevels }): Record<DefectDojoLevel, LevelVerdict> {
  return {
    code: { value: toSecurityStatus(scanLevelVerdict(levels.code.scans, "code")), covers: "default branch" },
    image: {
      value: toSecurityStatus(scanLevelVerdict(levels.image.scans, "image")),
      covers: "most severe scan · default branch",
    },
    runtime: projectRuntimeStatus(levels.runtime.environments),
  };
}
