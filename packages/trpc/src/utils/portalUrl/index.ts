import { stripTrailingSlash } from "@my-project/shared";

/** `DEFAULT_CLUSTER_NAME` is the cluster segment of each Portal route; no cluster name gives null. */
export function portalPageUrl(portalUrl: string, ...segments: string[]): string | null {
  const cluster = process.env.DEFAULT_CLUSTER_NAME;
  if (!cluster || !portalUrl) return null;
  const path = ["c", cluster, ...segments].map(encodeURIComponent).join("/");
  return `${stripTrailingSlash(portalUrl)}/${path}`;
}
