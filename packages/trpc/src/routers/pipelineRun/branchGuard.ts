import { getBranchBuildBlock, type Codebase, type CodebaseBranch } from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import type { K8sClient } from "../../clients/k8s/index.js";
import { findBuildInProgress } from "../../facades/pipelineRun/liveStore.js";
import { validationCause } from "../../utils/restErrorReason/index.js";

interface BranchBuildScope {
  namespace: string;
  project: string;
  codebase: Codebase;
  codebaseBranch: CodebaseBranch;
}

export async function assertBranchAcceptsBuild(
  k8sClient: Pick<K8sClient, "listResource">,
  { namespace, project, codebase, codebaseBranch }: BranchBuildScope
): Promise<void> {
  const buildBlock = getBranchBuildBlock(codebase, codebaseBranch);

  if (buildBlock === "notReady") {
    throw new TRPCError({
      code: "CONFLICT",
      message: `branch '${codebaseBranch.spec.branchName}' of codebase '${project}' is not ready`,
      cause: validationCause("branch_not_ready", { project, branch: codebaseBranch.spec.branchName }),
    });
  }

  if (buildBlock === "stale") {
    throw new TRPCError({
      code: "CONFLICT",
      message: `branch '${codebaseBranch.spec.branchName}' of codebase '${project}' is stale`,
      cause: validationCause("branch_stale", { project, branch: codebaseBranch.spec.branchName }),
    });
  }

  const runInProgress = await findBuildInProgress(k8sClient, namespace, codebaseBranch.metadata.name);

  if (runInProgress) {
    throw new TRPCError({
      code: "CONFLICT",
      message: `a build is already running for branch '${codebaseBranch.spec.branchName}' of codebase '${project}'`,
      cause: validationCause("build_in_progress", { pipelineRun: runInProgress.metadata.name, namespace }),
    });
  }
}
