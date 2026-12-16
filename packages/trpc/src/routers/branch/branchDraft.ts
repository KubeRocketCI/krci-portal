import {
  createCodebaseBranchDraftObject,
  resolveCodebaseBranchDefaults,
  type Codebase,
  type CodebaseBranch,
  type CodebaseBranchDraft,
} from "@my-project/shared";
import { K8sClient } from "../../clients/k8s/index.js";
import type { BranchCreateInput } from "../../schemas/branch.js";
import { invalidFieldsError } from "../../utils/restErrorReason/index.js";
import { withAccess } from "../pipelineRun/apiErrors.js";
import { findGitServer } from "../pipelineRun/lookup.js";

type PipelineField = "buildPipeline" | "reviewPipeline";

function pipelinesRequired(fields: PipelineField[]) {
  return invalidFieldsError(
    fields.map((field) => ({
      field,
      rule: "is required: the Default Branch has none and the Git server of the Project does not exist",
    })),
    `${fields.join(" and ")}: no default name can be resolved`
  );
}

/**
 * The input first, then the defaults of the browser form (`resolveCodebaseBranchDefaults`).
 * The Git server is read only for a Build or Review pipeline name that no other source gives.
 */
export async function createBranchDraft(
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
  let defaults = resolveCodebaseBranchDefaults({
    codebase,
    defaultBranch,
    gitServer: undefined,
    branchName: input.name,
  });

  const needsGitServer =
    (!input.buildPipeline && !defaults.pipelines.build) || (!input.reviewPipeline && !defaults.pipelines.review);

  if (needsGitServer) {
    const gitServer = await withAccess("GitServers", "get", namespace, () =>
      findGitServer(k8sClient, namespace, codebase.spec.gitServer)
    );
    defaults = resolveCodebaseBranchDefaults({ codebase, defaultBranch, gitServer, branchName: input.name });
  }

  const build = input.buildPipeline ?? defaults.pipelines.build;
  const review = input.reviewPipeline ?? defaults.pipelines.review;
  const missing: PipelineField[] = [];
  if (!build) missing.push("buildPipeline");
  if (!review) missing.push("reviewPipeline");
  if (missing.length > 0) throw pipelinesRequired(missing);

  return createCodebaseBranchDraftObject({
    codebase: codebase.metadata.name,
    branchName: input.name,
    fromCommit: input.fromCommit ?? defaults.fromCommit,
    release: false,
    pipelines: { build, review, ...(defaults.pipelines.security && { security: defaults.pipelines.security }) },
    version: defaults.version,
  });
}
