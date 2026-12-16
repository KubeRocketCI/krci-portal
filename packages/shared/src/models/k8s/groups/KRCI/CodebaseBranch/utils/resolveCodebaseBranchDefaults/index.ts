import { isKRCIVersioning } from "../../../../../../../utils/isKRCIVersioning.js";
import {
  createBranchVersion,
  getVersionAndPostfixFromVersioningString,
} from "../../../../../../../utils/versioning.js";
import { createBuildPipelineRef } from "../../../../Tekton/Pipeline/utils/createBuildPipelineRef/index.js";
import { createReviewPipelineRef } from "../../../../Tekton/Pipeline/utils/createReviewPipelineRef/index.js";
import type { Codebase } from "../../../Codebase/types.js";
import type { GitServer } from "../../../GitServer/types.js";
import type { CodebaseBranch } from "../../types.js";

export interface CodebaseBranchDefaults {
  fromCommit: string;
  /** Undefined: the new Branch has no version. */
  version: string | undefined;
  /** An empty name: no source gives it. The Git server derives `build` and `review`; `security` comes from the Default Branch only. */
  pipelines: { build: string; review: string; security: string };
}

/** The defaults of a new Branch, shared by the create form of the browser and the create route. */
export function resolveCodebaseBranchDefaults({
  codebase,
  defaultBranch,
  gitServer,
  branchName,
}: {
  codebase: Codebase;
  /** The Branch whose Git branch name is `spec.defaultBranch` of the Project; undefined when the Project has none. */
  defaultBranch: CodebaseBranch | undefined;
  gitServer: GitServer | undefined;
  /** Undefined: the version is the Default Branch version, as the browser form shows it before a name is typed. */
  branchName?: string;
}): CodebaseBranchDefaults {
  const branchVersion = (): string | undefined => {
    const defaultBranchVersion = defaultBranch?.spec.version;
    if (!defaultBranchVersion || !isKRCIVersioning(codebase.spec.versioning.type)) return undefined;
    if (branchName === undefined) return defaultBranchVersion;

    const { version: versionStart } = getVersionAndPostfixFromVersioningString(defaultBranchVersion);
    return createBranchVersion(versionStart, defaultBranchVersion, branchName).version;
  };

  // The ref functions return the pipeline of a Default Branch they get, also an empty one: pass it only when it has the pipeline.
  const refInput = (pipeline: "build" | "review") => ({
    defaultBranch: defaultBranch?.spec.pipelines?.[pipeline] ? defaultBranch : undefined,
    gitServer,
    codebase,
  });

  return {
    fromCommit: codebase.spec.defaultBranch,
    version: branchVersion(),
    pipelines: {
      build: createBuildPipelineRef(refInput("build")),
      review: createReviewPipelineRef(refInput("review")),
      security: defaultBranch?.spec.pipelines?.security ?? "",
    },
  };
}
