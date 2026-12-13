import { stripTrailingSlash } from "@my-project/shared";

/** `DEFAULT_CLUSTER_NAME` is the cluster segment of each Portal route; no cluster name gives null. */
export function portalPageUrl(portalUrl: string, ...segments: string[]): string | null {
  const cluster = process.env.DEFAULT_CLUSTER_NAME;
  if (!cluster || !portalUrl) return null;
  const path = ["c", cluster, ...segments].map(encodeURIComponent).join("/");
  return `${stripTrailingSlash(portalUrl)}/${path}`;
}

/** The client route `PATH_PROJECT_DETAILS_FULL`; `tab` is a value of its `routeSearchTabSchema`. */
export function projectPageUrl(portalUrl: string, namespace: string, project: string, tab?: "branches"): string | null {
  const url = portalPageUrl(portalUrl, "projects", namespace, project);
  return url && tab ? `${url}?tab=${tab}` : url;
}

/** The client route `PATH_CDPIPELINE_DETAILS_FULL`. */
export function deploymentPageUrl(portalUrl: string, namespace: string, deployment: string): string | null {
  return portalPageUrl(portalUrl, "cdpipelines", namespace, deployment);
}

/** The client route `PATH_CDPIPELINE_STAGE_DETAILS_FULL`; `environment` is `spec.name` of the Stage. */
export function environmentPageUrl(
  portalUrl: string,
  namespace: string,
  deployment: string,
  environment: string
): string | null {
  return portalPageUrl(portalUrl, "cdpipelines", namespace, deployment, "stages", environment);
}
