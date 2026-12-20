import { TRPCError } from "@trpc/server";
import { z } from "@my-project/shared";

/**
 * Public `error.reason` tags of the `sendRestError` envelope.
 *
 * Client-visible: add a tag only when it is intended public API. A
 * `cause.reason` outside this list is dropped. Published in the OpenAPI
 * document as `x-krci-reasons`; the krci CLI keys on these values
 * (`cli/internal/portal/start.go`, `build.go`).
 */
export const REST_ERROR_REASONS = [
  "archive_not_configured",
  "archive_unreachable",
  "branch_ambiguous",
  "branch_exists",
  "branch_not_found",
  "branch_not_ready",
  "branch_stale",
  "build_in_progress",
  "build_pipeline_not_configured",
  "build_template_misconfigured",
  "deploy_in_progress",
  "deploy_template_misconfigured",
  "deploy_template_not_found",
  "deployment_not_found",
  "environment_not_found",
  "git_server_not_found",
  "gitlab_ci_not_supported",
  "invalid_input",
  "list_truncated",
  "malformed_trigger_template_label",
  "managed_param_override",
  "param_not_declared",
  "permission_denied",
  "pipeline_not_found",
  "pipelinerun_not_found",
  "project_not_found",
  "project_not_in_deployment",
  "project_version_missing",
  "rerun_superseded",
  "task_not_found",
  "trigger_template_not_found",
  "unauthenticated",
  "version_not_found",
] as const;

export type RestErrorReason = (typeof REST_ERROR_REASONS)[number];

/** An error text, a URL or a host:port fails this schema; the message falls back to the status phrase. */
const publicName = z
  .string()
  .max(253)
  .regex(/^[^\s\p{Cc}"'`:<>{}\\]+$/u);

const publicField = z
  .string()
  .max(1000)
  .regex(/^[A-Za-z0-9_./?-]+$/);

const publicRule = z
  .string()
  .max(200)
  .regex(/^[A-Za-z0-9 ,:.+_-]+$/);

const invalidField = z.object({ field: publicField, rule: publicRule }).strict();

export const ACCESS_VERBS = ["list", "get", "create"] as const;

export type AccessVerb = (typeof ACCESS_VERBS)[number];

const ACCESS_RESOURCES = [
  "Applications",
  "Branches",
  "Deployments",
  "Environments",
  "GitServers",
  "PipelineRuns",
  "Pipelines",
  "Projects",
  "QuickLinks",
  "TaskRuns",
  "TriggerTemplates",
  "Versions",
] as const;

export type AccessResource = (typeof ACCESS_RESOURCES)[number];

const TOKEN_FAULTS = ["missing", "expired", "invalid"] as const;

export type TokenFault = (typeof TOKEN_FAULTS)[number];

const none = z.strictObject({});

const REST_ERROR_PARAMS = {
  archive_not_configured: none,
  archive_unreachable: none,
  branch_ambiguous: z.object({ project: publicName, branch: publicName }).strict(),
  branch_exists: z.object({ project: publicName, branch: publicName }).strict(),
  branch_not_found: z.object({ project: publicName, branch: publicName }).strict(),
  branch_not_ready: z.object({ project: publicName, branch: publicName }).strict(),
  branch_stale: z.object({ project: publicName, branch: publicName }).strict(),
  build_in_progress: z.object({ pipelineRun: publicName, namespace: publicName }).strict(),
  build_pipeline_not_configured: z.object({ project: publicName, branch: publicName }).strict(),
  build_template_misconfigured: z.object({ triggerTemplate: publicName }).strict(),
  deploy_in_progress: z.object({ pipelineRun: publicName, namespace: publicName }).strict(),
  deploy_template_misconfigured: z.object({ triggerTemplate: publicName }).strict(),
  /** No `triggerTemplate`: the reference is not a Kubernetes name. */
  deploy_template_not_found: z
    .object({
      deployment: publicName,
      environment: publicName,
      namespace: publicName,
      triggerTemplate: publicName.optional(),
    })
    .strict(),
  deployment_not_found: z.object({ deployment: publicName, namespace: publicName }).strict(),
  environment_not_found: z.object({ deployment: publicName, environment: publicName }).strict(),
  /** No `gitServer`: the reference is not a Kubernetes name. */
  git_server_not_found: z.object({ project: publicName, gitServer: publicName.optional() }).strict(),
  gitlab_ci_not_supported: z.object({ project: publicName }).strict(),
  invalid_input: z.object({ fields: z.array(invalidField).min(1), more: z.number().int().min(0) }).strict(),
  list_truncated: z.object({ kind: publicName, namespace: publicName }).strict(),
  malformed_trigger_template_label: z.object({ pipeline: publicName }).strict(),
  managed_param_override: z.object({ param: publicName }).strict(),
  param_not_declared: z.object({ param: publicName, pipeline: publicName, type: publicName.optional() }).strict(),
  permission_denied: z
    .object({ verb: z.enum(ACCESS_VERBS), namespace: publicName, resource: z.enum(ACCESS_RESOURCES) })
    .strict(),
  pipeline_not_found: z.object({ pipeline: publicName, namespace: publicName }).strict(),
  pipelinerun_not_found: z.object({ pipelineRun: publicName, namespace: publicName }).strict(),
  project_not_found: z.object({ project: publicName, namespace: publicName }).strict(),
  project_not_in_deployment: z.object({ deployment: publicName, projects: z.array(publicName).min(1) }).strict(),
  project_version_missing: z.object({ deployment: publicName, projects: z.array(publicName).min(1) }).strict(),
  rerun_superseded: z
    .object({
      pipelineRun: publicName,
      newerPipelineRun: publicName,
      namespace: publicName,
      scope: z.enum(["branch", "environment"]),
    })
    .strict(),
  task_not_found: z.object({ task: publicName, pipelineRun: publicName }).strict(),
  trigger_template_not_found: z.object({ triggerTemplate: publicName, namespace: publicName }).strict(),
  unauthenticated: z.object({ token: z.enum(TOKEN_FAULTS) }).strict(),
  /** No source: the Version source of the Project is not known. */
  version_not_found: z
    .object({
      project: publicName,
      version: publicName,
      sourceBranch: publicName.optional(),
      sourceEnvironment: publicName.optional(),
    })
    .strict(),
} satisfies Record<RestErrorReason, z.ZodTypeAny>;

export type RestErrorParams<R extends RestErrorReason> = z.infer<(typeof REST_ERROR_PARAMS)[R]>;

const TOKEN_FAULT_SENTENCES: Record<TokenFault, string> = {
  missing: "The request has no token.",
  expired: "The token is expired.",
  invalid: "The token is not valid.",
};

const projectsText = (projects: readonly string[]) =>
  `${projects.length === 1 ? "Project" : "Projects"} ${projects.join(", ")}`;

const REST_ERROR_MESSAGES: { [R in RestErrorReason]: (params: RestErrorParams<R>) => string } = {
  archive_not_configured: () =>
    "The run history is not configured. It is the only source of logs and of PipelineRuns that are not live. " +
    "A later call does not help.",
  archive_unreachable: () => "The run history does not answer. A later call can succeed.",
  branch_ambiguous: ({ project, branch }) =>
    `More than one Branch resource of the Project ${project} has the Git branch ${branch}. ` +
    "A platform administrator removes the duplicate.",
  branch_exists: ({ project, branch }) =>
    `The Project ${project} has a Branch with the Git branch ${branch}. ` +
    "A create needs a Git branch name that no Branch of the Project has.",
  branch_not_found: ({ project, branch }) => `The Project ${project} has no Branch ${branch}.`,
  branch_not_ready: ({ project, branch }) =>
    `The Branch ${branch} of the Project ${project} is not ready. ` +
    "A build can start when the status of the Branch is created.",
  branch_stale: ({ project, branch }) =>
    `The codebase operator did not find the Git branch ${branch} in the Git repository of the Project ${project} at its last check. ` +
    "After a push of the Git branch, a build can start at the next check. A restart of the codebase operator starts a check.",
  build_in_progress: ({ pipelineRun, namespace }) =>
    `A build of this Branch is in progress: the PipelineRun ${pipelineRun} in the namespace ${namespace}. ` +
    "Start a new build after this PipelineRun ends.",
  build_pipeline_not_configured: ({ project, branch }) =>
    `The Branch ${branch} of the Project ${project} has no build pipeline. ` +
    "Set the build pipeline of the Branch, then call again.",
  build_template_misconfigured: ({ triggerTemplate }) =>
    `The build TriggerTemplate ${triggerTemplate} has no resource template. ` +
    "A platform administrator corrects the TriggerTemplate.",
  deploy_in_progress: ({ pipelineRun, namespace }) =>
    `A Deploy run or a Clean run of this Environment is in progress: the PipelineRun ${pipelineRun} in the namespace ${namespace}. ` +
    "Call again after this PipelineRun ends.",
  deploy_template_misconfigured: ({ triggerTemplate }) =>
    `The deploy TriggerTemplate ${triggerTemplate} has no resource template with metadata and spec. ` +
    "A platform administrator corrects the TriggerTemplate.",
  deploy_template_not_found: ({ deployment, environment, namespace, triggerTemplate }) =>
    triggerTemplate === undefined
      ? `The TriggerTemplate reference of the Environment ${environment} of the Deployment ${deployment} is not a Kubernetes name. ` +
        "A platform administrator corrects the Environment."
      : `The Environment ${environment} of the Deployment ${deployment} names the TriggerTemplate ${triggerTemplate}, ` +
        `and the namespace ${namespace} has no TriggerTemplate with this name. ` +
        "A platform administrator adds the TriggerTemplate or corrects the Environment.",
  deployment_not_found: ({ deployment, namespace }) => `The namespace ${namespace} has no Deployment ${deployment}.`,
  environment_not_found: ({ deployment, environment }) =>
    `The Deployment ${deployment} has no Environment ${environment}.`,
  git_server_not_found: ({ project, gitServer }) =>
    gitServer === undefined
      ? `The Git server reference of the Project ${project} is not a Kubernetes name. ` +
        "A platform administrator corrects the Git server of the Project."
      : `The Git server ${gitServer} of the Project ${project} does not exist. ` +
        "A platform administrator adds the Git server.",
  gitlab_ci_not_supported: ({ project }) =>
    `The Project ${project} uses GitLab CI. This call starts Tekton builds only.`,
  invalid_input: ({ fields, more }) =>
    ["The input is not valid.", ...fields.map(({ field, rule }) => `\`${field}\` ${rule}.`)]
      .concat(more > 0 ? [`${more} more ${more === 1 ? "field is" : "fields are"} not valid.`] : [])
      .join(" "),
  list_truncated: ({ kind, namespace }) =>
    `The Kubernetes API returned a part of the ${kind} list in the namespace ${namespace}. Call again.`,
  malformed_trigger_template_label: ({ pipeline }) =>
    `The Pipeline ${pipeline} has a TriggerTemplate label that is not a valid name. ` +
    "A platform administrator corrects the label.",
  managed_param_override: ({ param }) =>
    `The Portal manages the parameter ${param} for this run type. Remove it from the request.`,
  param_not_declared: ({ param, pipeline, type }) =>
    `The Pipeline ${pipeline} does not declare the parameter ${param} as a text parameter` +
    (type ? ` (it declares ${type})` : "") +
    ". Remove it from the request or choose a declared text parameter.",
  permission_denied: ({ verb, namespace, resource }) =>
    `The Caller has no permission to ${verb} ${resource} in the namespace ${namespace}. ` +
    "A platform administrator gives this permission. A call with the same token fails.",
  pipeline_not_found: ({ pipeline, namespace }) => `The namespace ${namespace} has no Pipeline ${pipeline}.`,
  pipelinerun_not_found: ({ pipelineRun, namespace }) =>
    `The namespace ${namespace} has no PipelineRun ${pipelineRun}. The list call gives the PipelineRun names.`,
  project_not_found: ({ project, namespace }) => `The namespace ${namespace} has no Project ${project}.`,
  project_not_in_deployment: ({ deployment, projects }) =>
    `The Deployment ${deployment} does not deploy the ${projectsText(projects)}. ` +
    "Give one item in `versions` for each Project of the Deployment, and no other item.",
  project_version_missing: ({ deployment, projects }) =>
    `The request has no Version for the ${projectsText(projects)} of the Deployment ${deployment}. ` +
    "Give one item in `versions` for each Project of the Deployment.",
  rerun_superseded: ({ pipelineRun, newerPipelineRun, namespace, scope }) =>
    scope === "branch"
      ? `A newer Build run of this Branch exists: the PipelineRun ${newerPipelineRun} in the namespace ${namespace}. ` +
        `A Rerun of the PipelineRun ${pipelineRun} can build an old commit again. ` +
        "Start a new build of the Branch, or Rerun the newer PipelineRun."
      : `A newer Deploy run or Clean run of this Environment exists: the PipelineRun ${newerPipelineRun} in the namespace ${namespace}. ` +
        `A Rerun of the PipelineRun ${pipelineRun} repeats an old request and can undo the newer run. ` +
        "Start a new deploy of the Environment, or Rerun the newer PipelineRun.",
  task_not_found: ({ task, pipelineRun }) =>
    `The PipelineRun ${pipelineRun} has no Task ${task}. The read call of the PipelineRun gives the Task names.`,
  trigger_template_not_found: ({ triggerTemplate, namespace }) =>
    `The namespace ${namespace} has no TriggerTemplate ${triggerTemplate}. ` +
    "A platform administrator adds the TriggerTemplate.",
  unauthenticated: ({ token }) =>
    `${TOKEN_FAULT_SENTENCES[token]} Give the client a new token and call again. ` +
    "The Portal gives a user token with Copy Token. A call with the same token fails.",
  version_not_found: ({ project, version, sourceBranch, sourceEnvironment }) => {
    let source = "the Version source of the Project is not known";
    if (sourceBranch !== undefined) source = `the Version source is the Branch ${sourceBranch}`;
    else if (sourceEnvironment !== undefined) source = `the Version source is the Environment ${sourceEnvironment}`;
    return (
      `The Project ${project} has no Version ${version} in this Environment: ${source}. ` +
      "The projects read of the Environment gives the Version source and the Latest version."
    );
  },
};

/** `params` is untrusted. */
export function restErrorMessage(reason: RestErrorReason, params: unknown): string | undefined {
  const parsed = (REST_ERROR_PARAMS[reason] as z.ZodTypeAny).safeParse(params ?? {});
  const render = REST_ERROR_MESSAGES[reason] as (params: unknown) => string;
  return parsed.success ? render(parsed.data) : undefined;
}

export type ParamsArgs<R extends RestErrorReason> = string extends keyof RestErrorParams<R>
  ? []
  : keyof RestErrorParams<R> extends never
    ? []
    : [params: RestErrorParams<R>];

export type PublicReason = { [R in RestErrorReason]: { reason: R; params: RestErrorParams<R> } }[RestErrorReason];

export function causeReasonOf(error: unknown): unknown {
  return error instanceof TRPCError ? (error.cause as { reason?: unknown } | undefined)?.reason : undefined;
}

export function publicCause<S extends string, R extends RestErrorReason>(
  source: S,
  reason: R,
  ...[params]: ParamsArgs<R>
) {
  return { source, reason, params: params ?? {} };
}

/** A 400 `invalid_input` for the given fields, at least one; `message` goes to the server log only. */
export function invalidFieldsError(fields: { field: string; rule: string }[], message: string): TRPCError {
  return new TRPCError({
    code: "BAD_REQUEST",
    message,
    cause: validationCause("invalid_input", { fields, more: 0 }),
  });
}

/** A 400 `invalid_input` for one field; `message` goes to the server log only. */
export function invalidInputError(field: string, rule: string, message: string): TRPCError {
  return invalidFieldsError([{ field, rule }], message);
}

/** `TRPCError` cause for a request rejected by a procedure's own checks. */
export function validationCause<R extends RestErrorReason>(reason: R, ...params: ParamsArgs<R>) {
  return publicCause("validation" as const, reason, ...params);
}

/**
 * Canonical tag for an untrusted `cause.reason`, or `undefined`.
 *
 * Returns literals, never the input value. Each case must match an entry of
 * `REST_ERROR_REASONS`; the unit test enforces it.
 */
export function toRestErrorReason(value: unknown): RestErrorReason | undefined {
  switch (value) {
    case "archive_not_configured":
      return "archive_not_configured";
    case "archive_unreachable":
      return "archive_unreachable";
    case "branch_ambiguous":
      return "branch_ambiguous";
    case "branch_exists":
      return "branch_exists";
    case "branch_not_found":
      return "branch_not_found";
    case "branch_not_ready":
      return "branch_not_ready";
    case "branch_stale":
      return "branch_stale";
    case "build_in_progress":
      return "build_in_progress";
    case "build_pipeline_not_configured":
      return "build_pipeline_not_configured";
    case "build_template_misconfigured":
      return "build_template_misconfigured";
    case "deploy_in_progress":
      return "deploy_in_progress";
    case "deploy_template_misconfigured":
      return "deploy_template_misconfigured";
    case "deploy_template_not_found":
      return "deploy_template_not_found";
    case "deployment_not_found":
      return "deployment_not_found";
    case "environment_not_found":
      return "environment_not_found";
    case "git_server_not_found":
      return "git_server_not_found";
    case "gitlab_ci_not_supported":
      return "gitlab_ci_not_supported";
    case "invalid_input":
      return "invalid_input";
    case "list_truncated":
      return "list_truncated";
    case "malformed_trigger_template_label":
      return "malformed_trigger_template_label";
    case "managed_param_override":
      return "managed_param_override";
    case "param_not_declared":
      return "param_not_declared";
    case "permission_denied":
      return "permission_denied";
    case "pipeline_not_found":
      return "pipeline_not_found";
    case "pipelinerun_not_found":
      return "pipelinerun_not_found";
    case "project_not_found":
      return "project_not_found";
    case "project_not_in_deployment":
      return "project_not_in_deployment";
    case "project_version_missing":
      return "project_version_missing";
    case "rerun_superseded":
      return "rerun_superseded";
    case "task_not_found":
      return "task_not_found";
    case "trigger_template_not_found":
      return "trigger_template_not_found";
    case "unauthenticated":
      return "unauthenticated";
    case "version_not_found":
      return "version_not_found";
    default:
      return undefined;
  }
}
