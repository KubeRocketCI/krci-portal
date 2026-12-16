import { isKRCIVersioning } from "../../../../../../../utils/isKRCIVersioning.js";
import { createBuildPipelineRef } from "../../../../Tekton/Pipeline/utils/createBuildPipelineRef/index.js";
import { createReviewPipelineRef } from "../../../../Tekton/Pipeline/utils/createReviewPipelineRef/index.js";
import { createSecurityPipelineRef } from "../../../../Tekton/Pipeline/utils/createSecurityPipelineRef/index.js";
import type { Codebase } from "../../../Codebase/types.js";
import type { GitServer } from "../../../GitServer/types.js";
import type { CodebaseBranch } from "../../types.js";

export interface CodebaseBranchDefaults {
  fromCommit: string;
  /** Undefined: the new Branch has no version. */
  version: string | undefined;
  /** An empty name: the Default Branch has none and no Git server was given to derive it. */
  pipelines: { build: string; review: string; security: string };
}

/**
 * The start source, the pipelines and the version that a new Branch takes when the Caller sets none.
 * One implementation for the create form of the browser and the create route.
 */
export function resolveCodebaseBranchDefaults({
  codebase,
  defaultBranch,
  gitServer,
}: {
  codebase: Codebase;
  /** The Branch whose Git branch name is `spec.defaultBranch` of the Project; undefined when the Project has none. */
  defaultBranch: CodebaseBranch | undefined;
  gitServer: GitServer | undefined;
}): CodebaseBranchDefaults {
  const defaultBranchVersion = defaultBranch?.spec.version;

  // The ref functions return the pipeline of a Default Branch they get, also an empty one: pass it only when it has the pipeline.
  const refInput = (pipeline: "build" | "review" | "security") => ({
    defaultBranch: (defaultBranch?.spec.pipelines?.[pipeline] ? defaultBranch : undefined) as CodebaseBranch,
    gitServer: gitServer as GitServer,
    codebase,
  });

  return {
    fromCommit: codebase.spec.defaultBranch,
    version: defaultBranchVersion && isKRCIVersioning(codebase.spec.versioning.type) ? defaultBranchVersion : undefined,
    pipelines: {
      build: createBuildPipelineRef(refInput("build")),
      review: createReviewPipelineRef(refInput("review")),
      security: createSecurityPipelineRef(refInput("security")),
    },
  };
}
