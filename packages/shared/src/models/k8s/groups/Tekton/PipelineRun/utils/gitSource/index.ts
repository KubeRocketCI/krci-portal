import type { GitServerCloneSource } from "../../../../KRCI/index.js";
import { WHOLE_TT_PARAM_RE } from "../resolveTaskRunServiceAccount/index.js";

const GIT_CREDENTIALS_WORKSPACE = "git-creds";
/** The name in edp-tekton 0.30.0 and earlier. */
const LEGACY_GIT_CREDENTIALS_WORKSPACE = "ssh-creds";

const GIT_CREDENTIALS_WORKSPACES = [GIT_CREDENTIALS_WORKSPACE, LEGACY_GIT_CREDENTIALS_WORKSPACE];

export const GIT_SOURCE_URL_PARAM = "git-source-url";
export const GIT_SOURCE_PROJECT_PARAM = "CODEBASE_NAME";

interface Workspace {
  name: string;
  secret?: { secretName?: string };
}

interface Param {
  name: string;
  value?: unknown;
}

/** A manifest from the YAML editor can have any form. */
type Run = { spec?: { workspaces?: unknown; params?: unknown } } | null | undefined;

const listOf = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

const workspacesOf = (run: Run) => listOf<Workspace>(run?.spec?.workspaces);

const paramOf = (run: Run, name: string) => listOf<Param>(run?.spec?.params).find((param) => param?.name === name);

const gitSecretsOf = (run: Run) =>
  workspacesOf(run).flatMap((workspace) =>
    workspace?.secret && GIT_CREDENTIALS_WORKSPACES.includes(workspace.name) ? [workspace.secret] : []
  );

/** edp-tekton 0.31.0 leaves the name to the interceptor: `$(tt.params.gitSecretName)`. */
const isUnsetSecretName = (secretName: string | undefined) => !secretName || WHOLE_TT_PARAM_RE.test(secretName);

/** The autotests TriggerTemplates hold an example URL with `<org-or-account-name>`. */
const isUnsetUrl = (value: unknown) => typeof value === "string" && (value === "" || value.includes("<"));

/**
 * A secret name that the TriggerTemplate fixes stays, except with an HTTPS source:
 * the Git tasks pick the login from the URL scheme, so the URL and the secret must
 * come from the same GitServer.
 */
export function bindGitServerSecret(run: Run, { transport, secretName }: GitServerCloneSource): void {
  if (!secretName) {
    return;
  }

  for (const secret of gitSecretsOf(run)) {
    if (transport === "https" || isUnsetSecretName(secret.secretName)) {
      secret.secretName = secretName;
    }
  }
}

export function needsGitServerSecret(run: Run): boolean {
  return gitSecretsOf(run).some((secret) => isUnsetSecretName(secret.secretName));
}

export function getGitSourceProject(run: Run): string | undefined {
  const value = paramOf(run, GIT_SOURCE_PROJECT_PARAM)?.value;

  return typeof value === "string" && value !== "" ? value : undefined;
}

export type GitSourceFault = "no_secret" | "url_conflict";

export function withGitServerSource<T extends Run>(
  run: T,
  source: GitServerCloneSource
): { run: T; fault?: undefined } | { fault: GitSourceFault } {
  if (!source.secretName) {
    return { fault: "no_secret" };
  }

  const bound = structuredClone(run);
  const url = paramOf(bound, GIT_SOURCE_URL_PARAM);

  if (url && isUnsetUrl(url.value)) {
    url.value = source.cloneUrl;
  }

  // The secret of an HTTPS GitServer holds no SSH key.
  if (source.transport === "https" && typeof url?.value === "string" && !url.value.startsWith("https://")) {
    return { fault: "url_conflict" };
  }

  bindGitServerSecret(bound, source);

  return { run: bound };
}

/**
 * For a copy of a run made on edp-tekton 0.30.0: the Pipelines of 0.31.0 declare only
 * the new name. Tekton ignores a binding that the Pipeline does not declare.
 */
export function bindGitCredentialsWorkspace(run: Run): void {
  const workspaces = workspacesOf(run);
  const legacy = workspaces.find((workspace) => workspace?.name === LEGACY_GIT_CREDENTIALS_WORKSPACE);

  if (!legacy || workspaces.some((workspace) => workspace?.name === GIT_CREDENTIALS_WORKSPACE)) {
    return;
  }

  workspaces.push({ ...structuredClone(legacy), name: GIT_CREDENTIALS_WORKSPACE });
}
