import {
  createCodebaseBranchDraftObject,
  resolveCodebaseBranchDefaults,
  type Codebase,
  type CodebaseBranch,
  type CodebaseBranchDraft,
} from "@my-project/shared";
import { K8sClient } from "../../clients/k8s/index.js";
import type { BranchCreateInput } from "../../schemas/branch.js";
import { invalidInputError } from "../../utils/restErrorReason/index.js";
import { withAccess } from "../pipelineRun/apiErrors.js";
import { findGitServer } from "../pipelineRun/lookup.js";

type PipelineField = "buildPipeline" | "reviewPipeline";

function pipelineRequired(field: PipelineField) {
  return invalidInputError(
    field,
    "is required: the Default Branch has none and the Git server of the Project does not exist",
    `${field} is required: no default name can be resolved`
  );
}

/**
 * The draft of a new Branch of `codebase`: the input, then the defaults of the browser form
 * (`resolveCodebaseBranchDefaults`). The Git server is read only for a pipeline name that has no other source.
 */
export async function createNewBranchDraft(
  k8sClient: Pick<K8sClient, "getResource">,
  {
    namespace,
    codebase,
    defaultBranch,
    input,
  }: {
    namespace: string;
    codebase: Codebase;
    defaultBranch: CodebaseBranch | undefined;
    input: Pick<BranchCreateInput, "name" | "fromCommit" | "buildPipeline" | "reviewPipeline">;
  }
): Promise<CodebaseBranchDraft> {
  let defaults = resolveCodebaseBranchDefaults({ codebase, defaultBranch, gitServer: undefined });

  const needsGitServer =
    (!input.buildPipeline && !defaults.pipelines.build) ||
    (!input.reviewPipeline && !defaults.pipelines.review) ||
    !defaults.pipelines.security;

  if (needsGitServer) {
    const gitServer = await withAccess("GitServers", "get", namespace, () =>
      findGitServer(k8sClient, namespace, codebase.spec.gitServer)
    );
    defaults = resolveCodebaseBranchDefaults({ codebase, defaultBranch, gitServer });
  }

  const build = input.buildPipeline ?? defaults.pipelines.build;
  const review = input.reviewPipeline ?? defaults.pipelines.review;
  if (!build) throw pipelineRequired("buildPipeline");
  if (!review) throw pipelineRequired("reviewPipeline");

  return createCodebaseBranchDraftObject({
    codebase: codebase.metadata.name,
    branchName: input.name,
    fromCommit: input.fromCommit ?? defaults.fromCommit,
    release: false,
    pipelines: { build, review, ...(defaults.pipelines.security && { security: defaults.pipelines.security }) },
    version: defaults.version,
  });
}
