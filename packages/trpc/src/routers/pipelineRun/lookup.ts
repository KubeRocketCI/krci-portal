import {
  codebaseBranchLabels,
  getBranchProject,
  K8sApiError,
  k8sCodebaseBranchConfig,
  k8sCodebaseConfig,
  k8sGitServerConfig,
  type Codebase,
  type CodebaseBranch,
  type GitServer,
  type K8sResourceConfig,
} from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import { K8sClient, type ResourceLister } from "../../clients/k8s/index.js";
import { tektonInputSchemas } from "../../schemas/tektonInput.js";
import { type PublicReason, validationCause } from "../../utils/restErrorReason/index.js";
import { handleK8sError } from "../k8s/utils/handleK8sError/index.js";

/**
 * Build the standard `cause` shape used by `handleK8sError` so downstream
 * consumers treat not-found errors the same as any other K8s error.
 * REST sends the tag message built from `params`, never this message.
 */
export function k8sNotFoundCause(error: K8sApiError, { reason, params }: PublicReason) {
  return {
    source: "k8s" as const,
    reason,
    params,
    statusCode: error.statusCode,
    statusText: error.statusText,
    responseBody: error.responseBody,
  };
}

/**
 * Wrap a K8s `getResource` call so a 404 surfaces as a tRPC `NOT_FOUND` with
 * a stable `reason` tag. Any other error flows through `handleK8sError`.
 */
export async function getResourceOrThrowNotFound<T>(
  fetch: () => Promise<T>,
  message: string,
  notFound: PublicReason
): Promise<T> {
  try {
    return await fetch();
  } catch (error) {
    if (error instanceof K8sApiError && error.statusCode === 404) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message,
        cause: k8sNotFoundCause(error, notFound),
      });
    }

    throw handleK8sError(error);
  }
}

/** `getResource` wrapper: 404 yields `undefined`; any other error goes through `handleK8sError`. */
export async function getResourceOrUndefined<T>(fetch: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fetch();
  } catch (error) {
    if (error instanceof K8sApiError && error.statusCode === 404) {
      return undefined;
    }

    throw handleK8sError(error);
  }
}

export function getCodebase(
  k8sClient: Pick<K8sClient, "getResource">,
  namespace: string,
  project: string
): Promise<Codebase> {
  return getResourceOrThrowNotFound<Codebase>(
    () => k8sClient.getResource(k8sCodebaseConfig, project, namespace) as Promise<Codebase>,
    `codebase '${project}' not found`,
    { reason: "project_not_found", params: { project, namespace } }
  );
}

export function isLabelValue(value: string): boolean {
  return tektonInputSchemas.k8sLabelValue.safeParse(value).success;
}

/** Undefined for a name that is not a Kubernetes name (no read) and for a Git server that does not exist. */
export function findGitServer(
  k8sClient: Pick<K8sClient, "getResource">,
  namespace: string,
  gitServerName: string
): Promise<GitServer | undefined> {
  if (!tektonInputSchemas.k8sSubdomainName.safeParse(gitServerName).success) return Promise.resolve(undefined);
  return getResourceOrUndefined<GitServer>(
    () => k8sClient.getResource(k8sGitServerConfig, gitServerName, namespace) as Promise<GitServer>
  );
}

/** `spec.gitServer` is text that the Codebase author sets; the read runs with the token of the caller. */
export async function getProjectGitServer(
  k8sClient: Pick<K8sClient, "getResource">,
  namespace: string,
  codebase: Codebase
): Promise<GitServer> {
  const project = codebase.metadata.name;
  const gitServerName = codebase.spec.gitServer;

  if (!tektonInputSchemas.k8sSubdomainName.safeParse(gitServerName).success) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: `codebase '${project}' references a git server that is not a Kubernetes name`,
      cause: validationCause("git_server_not_found", { project }),
    });
  }

  return getResourceOrThrowNotFound<GitServer>(
    () => k8sClient.getResource(k8sGitServerConfig, gitServerName, namespace) as Promise<GitServer>,
    `codebase '${project}' references a git server that does not exist`,
    { reason: "git_server_not_found", params: { project, gitServer: gitServerName } }
  );
}

export async function listProjectBranches(
  k8sClient: ResourceLister,
  namespace: string,
  project: string
): Promise<CodebaseBranch[]> {
  const labelled = await listCompleteOrThrow<CodebaseBranch>(
    k8sClient,
    k8sCodebaseBranchConfig,
    namespace,
    `${codebaseBranchLabels.codebase}=${project}`
  );
  return labelled.filter((item) => getBranchProject(item) === project);
}

/** A Branch counts only when its Project label equals `spec.codebaseName`, as in `listProjectBranches`. */
export async function listBranchesByGitName(
  k8sClient: ResourceLister,
  namespace: string,
  gitBranchName: string
): Promise<CodebaseBranch[]> {
  const all = await listCompleteOrThrow<CodebaseBranch>(k8sClient, k8sCodebaseBranchConfig, namespace, "");
  return all.filter((item) => item.spec?.branchName === gitBranchName && getBranchProject(item) !== null);
}

function branchNotFound(project: string, branch: string): TRPCError {
  return new TRPCError({
    code: "NOT_FOUND",
    message: `branch '${branch}' of codebase '${project}' not found`,
    cause: validationCause("branch_not_found", { project, branch }),
  });
}

/** The Branch label of a run holds the resource name, not the Git branch name. */
export async function getProjectBranch(
  k8sClient: ResourceLister,
  namespace: string,
  project: string,
  resourceName: string
): Promise<CodebaseBranch> {
  const codebaseBranches = await listProjectBranches(k8sClient, namespace, project);
  const found = codebaseBranches.find((item) => item.metadata.name === resourceName);

  if (!found) throw branchNotFound(project, resourceName);

  return found;
}

/** CodebaseBranch `metadata.name` is not predictable: the Portal appends a random suffix, manifests do not. */
export async function findCodebaseBranch(
  k8sClient: ResourceLister,
  namespace: string,
  project: string,
  branchName: string
): Promise<CodebaseBranch> {
  const codebaseBranches = await listProjectBranches(k8sClient, namespace, project);
  const matching = codebaseBranches.filter((item) => item.spec?.branchName === branchName);

  if (matching.length === 0) throw branchNotFound(project, branchName);

  if (matching.length > 1) {
    throw new TRPCError({
      code: "CONFLICT",
      message: `branch '${branchName}' of codebase '${project}' matches more than one CodebaseBranch`,
      cause: validationCause("branch_ambiguous", { project, branch: branchName }),
    });
  }

  return matching[0];
}

/**
 * Complete list of the resources matching `labelSelector`.
 *
 * No `limit` is sent: the apiserver returns the full set. A non-empty
 * `metadata.continue` marks a partial list; throws `list_truncated` in that
 * case. Never returns a partial list.
 */
export async function listCompleteOrThrow<T>(
  k8sClient: ResourceLister,
  resourceConfig: K8sResourceConfig,
  namespace: string,
  labelSelector: string
): Promise<T[]> {
  let list;

  try {
    list = await k8sClient.listResource(resourceConfig, namespace, labelSelector);
  } catch (error) {
    throw handleK8sError(error);
  }

  const continueToken = (list.metadata as { continue?: string } | undefined)?.continue;

  if (continueToken) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: `${resourceConfig.kind} list in namespace '${namespace}' was truncated`,
      cause: validationCause("list_truncated", { kind: resourceConfig.kind, namespace }),
    });
  }

  return (list.items ?? []) as unknown as T[];
}
