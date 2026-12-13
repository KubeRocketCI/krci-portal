import {
  ciTool,
  createBuildPipelineRunDraft,
  k8sGitServerConfig,
  k8sPipelineConfig,
  k8sTriggerTemplateConfig,
  triggerTemplateName,
  type Codebase,
  type CodebaseBranch,
  type GitServer,
  type Pipeline,
  type PipelineRun,
  type TriggerTemplate,
} from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import { K8sClient } from "../../clients/k8s/index.js";
import { tektonInputSchemas } from "../../schemas/tektonInput.js";
import { validationCause } from "../../utils/restErrorReason/index.js";
import { findCodebaseBranch, getCodebase, getResourceOrThrowNotFound, getResourceOrUndefined } from "./lookup.js";

export interface ResolveBuildDraftInput {
  namespace: string;
  codebase: string;
  /** Git branch name. Falls back to `codebase.spec.defaultBranch` when absent. */
  branch?: string;
}

export interface ResolvedBuildDraft {
  draft: PipelineRun;
  codebase: Codebase;
  codebaseBranch: CodebaseBranch;
}

/**
 * Resolve the inputs of `createBuildPipelineRunDraft` from a project name and
 * a branch name; render the draft. Steps run sequentially, each throwing
 * before the next: step order is the error-precedence contract of
 * `pipelineRun.build`.
 *
 * The returned draft carries the builder's `metadata.name`. Pinning the
 * namespace and swapping in a `generateName` is the caller's job.
 */
export async function resolveBuildDraft(
  k8sClient: K8sClient,
  { namespace, codebase: codebaseName, branch }: ResolveBuildDraftInput
): Promise<ResolvedBuildDraft> {
  const codebase = await getCodebase(k8sClient, namespace, codebaseName);

  // GitLab CI codebases build through GitFusion, which has no REST route yet.
  if (codebase.spec.ciTool === ciTool.gitlab) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `codebase '${codebaseName}' builds via GitLab CI, which this endpoint does not trigger`,
      cause: validationCause("gitlab_ci_not_supported", { project: codebaseName }),
    });
  }

  const branchName = branch || codebase.spec.defaultBranch;

  if (!branchName) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `codebase '${codebaseName}' has no default branch`,
      cause: validationCause("branch_not_specified", { project: codebaseName }),
    });
  }

  const codebaseBranch = await findCodebaseBranch(k8sClient, namespace, codebaseName, branchName);
  const buildPipelineName = codebaseBranch.spec?.pipelines?.build;

  if (!buildPipelineName) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `branch '${branchName}' of codebase '${codebaseName}' has no build pipeline configured`,
      cause: validationCause("build_pipeline_not_configured", { project: codebaseName, branch: branchName }),
    });
  }

  const gitServerName = codebase.spec.gitServer;

  // The Codebase author sets the name; the read runs with the token of the caller.
  if (!tektonInputSchemas.k8sSubdomainName.safeParse(gitServerName).success) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: `codebase '${codebaseName}' references a git server that is not a Kubernetes name`,
      cause: validationCause("git_server_not_found", { project: codebaseName }),
    });
  }

  const gitServer = await getResourceOrThrowNotFound<GitServer>(
    () => k8sClient.getResource(k8sGitServerConfig, gitServerName, namespace) as Promise<GitServer>,
    `codebase '${codebaseName}' references a git server that does not exist`,
    { reason: "git_server_not_found", params: { project: codebaseName, gitServer: gitServerName } }
  );

  const buildTriggerTemplateName = triggerTemplateName(gitServer.spec.gitProvider, "build");

  const triggerTemplate = await getResourceOrThrowNotFound<TriggerTemplate>(
    () =>
      k8sClient.getResource(k8sTriggerTemplateConfig, buildTriggerTemplateName, namespace) as Promise<TriggerTemplate>,
    `build TriggerTemplate for codebase '${codebaseName}' does not exist`,
    { reason: "trigger_template_not_found", params: { triggerTemplate: buildTriggerTemplateName, namespace } }
  );

  const resourceTemplate = triggerTemplate.spec?.resourcetemplates?.[0];

  if (!resourceTemplate) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `build TriggerTemplate for codebase '${codebaseName}' carries no resourcetemplates`,
      cause: validationCause("build_template_misconfigured", { triggerTemplate: buildTriggerTemplateName }),
    });
  }

  // Read for its app.edp.epam.com/service-account annotation only. A missing
  // Pipeline is tolerated: the builder falls back to the TriggerTemplate's
  // serviceAccount default, same as the UI.
  const pipeline = await getResourceOrUndefined<Pipeline>(
    () => k8sClient.getResource(k8sPipelineConfig, buildPipelineName, namespace) as Promise<Pipeline>
  );

  const draft = createBuildPipelineRunDraft({
    codebase,
    codebaseBranch,
    // The schema models only `spec.pipelineRef.name` on a resourcetemplate; the
    // runtime payload is a full PipelineRun, which the cast reflects. The
    // builder clones it before mutating.
    pipelineRunTemplate: resourceTemplate as unknown as PipelineRun,
    gitServer,
    pipeline,
    triggerTemplate,
  });

  return { draft, codebase, codebaseBranch };
}
