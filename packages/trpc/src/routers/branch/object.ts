import { checkIsDefaultBranch, codebaseBranchStatus, type Codebase, type CodebaseBranch } from "@my-project/shared";
import type { BranchObject } from "../../schemas/branch.js";
import { textOrNull } from "../../schemas/nullableText.js";
import { projectPageUrl } from "../../utils/portalUrl/index.js";

export function isBranchReady({ status }: Pick<CodebaseBranch, "status">): boolean {
  return status?.status === codebaseBranchStatus.created;
}

/** `codebase`: the Codebase that `spec.codebaseName` names. */
export function toBranchObject(codebaseBranch: CodebaseBranch, codebase: Codebase, portalUrl: string): BranchObject {
  const { spec, status } = codebaseBranch;
  return {
    name: spec.branchName,
    project: spec.codebaseName,
    default: checkIsDefaultBranch(codebase, codebaseBranch),
    release: spec.release === true,
    version: textOrNull(spec.version),
    buildPipeline: textOrNull(spec.pipelines?.build),
    reviewPipeline: textOrNull(spec.pipelines?.review),
    securityPipeline: textOrNull(spec.pipelines?.security),
    lastSuccessfulBuild: textOrNull(status?.lastSuccessfulBuild),
    status: textOrNull(status?.status),
    message: textOrNull(status?.detailedMessage),
    available: isBranchReady(codebaseBranch),
    portalUrl: projectPageUrl(portalUrl, codebase.metadata.namespace ?? "", codebase.metadata.name, "branches"),
  };
}
