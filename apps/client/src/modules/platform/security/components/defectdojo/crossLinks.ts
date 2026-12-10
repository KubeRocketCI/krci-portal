import type { ExposedSecretsRequest, VulnerabilitiesRequest } from "@my-project/shared";
import type { Search as ExposedSecretsSearch } from "@/modules/platform/security/pages/exposed-secrets/route";
import type { Search as VulnerabilitiesSearch } from "@/modules/platform/security/pages/vulnerabilities/route";

/** The scope of a list as the search of either page. Severity stays out: Exposed Secrets applies it to both lists. */
export type ScopeSearch = Pick<ExposedSecretsSearch, "cluster" | "namespace" | "codebase" | "state">;

/** The search of the Vulnerabilities page that a link from Exposed Secrets carries: the level and the scope. */
export type VulnerabilitiesLinkSearch = Pick<VulnerabilitiesSearch, "cluster" | "namespace" | "codebase" | "state"> & {
  level: "code" | "runtime";
};

type ScopedRequest = Exclude<VulnerabilitiesRequest | ExposedSecretsRequest, { level: "image" }>;

/**
 * The scope the two pages share, from the request of a list of either: the project of Code, the namespace of the
 * workloads of Runtime with its clusters only together with a namespace, and the state when it is not the default.
 * Severity and Search stay out: they narrow a list, not its scope.
 */
function scopeSearchOf(request: ScopedRequest): ScopeSearch {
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

/** The scope of a vulnerabilities list on Exposed Secrets, or `null` where that page has no list (Image). */
export function exposedSecretsSearchOf(request: VulnerabilitiesRequest): ScopeSearch | null {
  return request.level === "image" ? null : scopeSearchOf(request);
}

/** The scope of a secrets list on Vulnerabilities, at the level of the list. */
export function vulnerabilitiesSearchOf(request: ExposedSecretsRequest): VulnerabilitiesLinkSearch {
  return { level: request.level, ...scopeSearchOf(request) };
}
