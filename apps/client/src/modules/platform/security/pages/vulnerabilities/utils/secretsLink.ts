import type { VulnerabilitiesRequest } from "@my-project/shared";
import type { Search as ExposedSecretsSearch } from "@/modules/platform/security/pages/exposed-secrets/route";

/** The search of the Exposed Secrets page that the link carries. Severity stays out: that page applies it to both of its lists. */
export type ExposedSecretsLinkSearch = Pick<ExposedSecretsSearch, "cluster" | "namespace" | "codebase" | "state">;

/**
 * The scope of this list on Exposed Secrets, or `null` where that page has no list (Image). It carries the cluster
 * only together with a namespace, and the state when it is not the default.
 */
export function exposedSecretsSearchOf(request: VulnerabilitiesRequest): ExposedSecretsLinkSearch | null {
  if (request.level === "image") {
    return null;
  }

  const state = request.state === "active" ? undefined : request.state;
  if (request.level === "code") {
    return { ...(request.codebase && { codebase: request.codebase }), ...(state && { state }) };
  }

  return {
    ...(request.workloadNamespace && {
      namespace: request.workloadNamespace,
      ...(request.clusters && { cluster: request.clusters }),
    }),
    ...(state && { state }),
  };
}
