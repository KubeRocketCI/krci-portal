import {
  applicationLabels,
  compareNames,
  getApplicationLink,
  k8sApplicationConfig,
  k8sQuickLinkConfig,
  systemQuickLink,
  type Application,
  type QuickLink,
} from "@my-project/shared";
import { K8sClient } from "../../clients/k8s/index.js";
import type { TRPCContext } from "../../context/types.js";
import type { EnvironmentProject } from "../../schemas/environment.js";
import { textOrNull } from "../../schemas/nullableText.js";
import { causeReasonOf } from "../../utils/restErrorReason/index.js";
import { withAccess } from "../pipelineRun/apiErrors.js";
import { getResourceOrUndefined, isLabelValue, listCompleteOrThrow } from "../pipelineRun/lookup.js";
import { readDeployedState } from "./deployedState.js";
import { readProjectVersions, type EnvironmentScope } from "./versions.js";

/** Two Applications for one Project: the first by name, as the Portal page. */
export async function readApplications(
  k8sClient: Pick<K8sClient, "listResource">,
  namespace: string,
  deployment: string,
  environment: string
): Promise<Map<string, Application>> {
  // A value that no label can hold gives a 400 of the Kubernetes API, and no Application can carry it.
  if (!isLabelValue(deployment) || !isLabelValue(environment)) return new Map();

  const applications = await withAccess("Applications", "list", namespace, () =>
    listCompleteOrThrow<Application>(
      k8sClient,
      k8sApplicationConfig,
      namespace,
      `${applicationLabels.pipeline}=${deployment},${applicationLabels.stage}=${environment}`
    )
  );
  const byProject = new Map<string, Application>();
  for (const application of applications.sort((a, b) => compareNames(a.metadata.name, b.metadata.name))) {
    const project = application.metadata.labels?.[applicationLabels.appName];
    if (project && !byProject.has(project)) byProject.set(project, application);
  }
  return byProject;
}

function httpUrl(url: string): URL | undefined {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

async function readArgoCDUrl(
  k8sClient: Pick<K8sClient, "getResource">,
  ctx: Pick<TRPCContext, "req">,
  namespace: string
): Promise<URL | undefined> {
  let url: string | null;
  try {
    const quickLink = await withAccess("QuickLinks", "get", namespace, () =>
      getResourceOrUndefined(
        () => k8sClient.getResource(k8sQuickLinkConfig, systemQuickLink.argocd, namespace) as Promise<QuickLink>
      )
    );
    url = textOrNull(quickLink?.spec?.url);
  } catch (error) {
    if (causeReasonOf(error) === "permission_denied") throw error;
    ctx.req?.log?.warn({ err: error }, "Argo CD QuickLink read failed: argocdUrl is null");
    return undefined;
  }
  if (!url) return undefined;

  const argoCDUrl = httpUrl(url);
  if (!argoCDUrl) ctx.req?.log?.warn("Argo CD QuickLink URL is not an http URL: argocdUrl is null");
  return argoCDUrl;
}

export async function readEnvironmentProjects(
  k8sClient: Pick<K8sClient, "getResource" | "listResource">,
  ctx: Pick<TRPCContext, "req">,
  namespace: string,
  scope: EnvironmentScope
): Promise<EnvironmentProject[]> {
  const deployment = scope.cdPipeline.metadata.name;
  const environment = scope.environment.spec.name;
  const projects = [...new Set(scope.cdPipeline.spec.applications ?? [])].sort(compareNames);

  const applications = await readApplications(k8sClient, namespace, deployment, environment);
  const versions = await readProjectVersions(k8sClient, namespace, scope, projects);
  const argoCDUrl = applications.size > 0 ? await readArgoCDUrl(k8sClient, ctx, namespace) : undefined;

  return projects.map((project) => {
    const application = applications.get(project);
    return {
      project,
      ...readDeployedState(application),
      ...versions.get(project)!,
      argocdUrl: application && argoCDUrl ? getApplicationLink(argoCDUrl, deployment, environment, project) : null,
    };
  });
}
