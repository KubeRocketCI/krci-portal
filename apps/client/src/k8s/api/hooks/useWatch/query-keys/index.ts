import { ResourceLabels, sortByName } from "@my-project/shared";

const CLUSTER_SCOPE_KEY = "__cluster__";

/** Order-independent key segment for a `names` filter. */
export function serializeWatchListNames(names: string[]): string {
  return [...names].sort(sortByName).join(",");
}

export function getK8sItemPermissionsQueryCacheKey(
  clusterName: string,
  namespace: string,
  group: string,
  resourcePlural: string
): string[] {
  // `group` is part of RBAC identity: a CRD whose plural collides with a built-in
  // (e.g. `pods.mycompany.io` vs core `pods`) must not share a permissions cache entry.
  return ["k8s:itemPermissions", clusterName, namespace, group, resourcePlural];
}

export function getK8sWatchListQueryCacheKey(
  clusterName: string,
  namespace: string | undefined,
  group: string,
  resourcePlural: string,
  labels?: ResourceLabels,
  names?: string[]
): (string | undefined)[] {
  const nsKey = namespace ?? CLUSTER_SCOPE_KEY;
  const hasLabels = labels && Object.keys(labels).length > 0;

  // `group` is part of resource identity: a CRD whose plural collides with a
  // built-in (e.g. `pods.mycompany.io` vs core `pods`) or another CRD must not
  // share a watch cache entry.
  const key = ["k8s:watchList", clusterName, nsKey, group, resourcePlural];

  if (hasLabels) {
    key.push(Object.entries(labels).toString());
  }

  if (names && names.length > 0) {
    key.push(`names=${serializeWatchListNames(names)}`);
  }

  return key;
}

export function getK8sWatchItemQueryCacheKey(
  clusterName: string,
  namespace: string | undefined,
  group: string,
  resourcePlural: string,
  name: string | undefined
): (string | undefined)[] {
  return ["k8s:watchItem", clusterName, namespace ?? CLUSTER_SCOPE_KEY, group, resourcePlural, name];
}

/**
 * Returns the prefix key that matches ALL watchItem queries for a given
 * cluster + namespace + group + resource plural, regardless of the item name.
 * Use with {@link QueryClient.invalidateQueries} (prefix matching) to
 * invalidate every open detail page for a resource type in one call.
 */
export function getK8sWatchItemQueryCacheKeyPrefix(
  clusterName: string,
  namespace: string | undefined,
  group: string,
  resourcePlural: string
): string[] {
  return ["k8s:watchItem", clusterName, namespace ?? CLUSTER_SCOPE_KEY, group, resourcePlural];
}

export function getK8sDeploymentRevisionsQueryCacheKey(clusterName: string, namespace: string, name: string): string[] {
  return ["k8s:deploymentRevisions", clusterName, namespace, name];
}

export function getK8sAccessibleCustomResourcesQueryCacheKey(clusterName: string, namespace: string): string[] {
  // Namespace is part of the key: the SelfSubjectRulesReview behind this query is
  // namespace-scoped, so switching the default namespace must refetch the catalog.
  return ["k8s:accessibleCustomResources", clusterName, namespace];
}

export function getK8sDiscoveryDocumentQueryCacheKey(clusterName: string, group: string, version: string): string[] {
  // Keyed per group/version so every plural in one document shares a single request.
  // `clusterName` makes a cluster switch a natural miss rather than a stale hit.
  return ["k8s:discoveryDocument", clusterName, group, version];
}

export function getK8sListPollQueryCacheKey(
  clusterName: string,
  namespace: string | undefined,
  group: string,
  resourcePlural: string,
  fieldSelector?: string,
  limit?: number
): (string | number | undefined)[] {
  // Match the sibling builders' `undefined` sentinel; TanStack Query hashes a
  // trailing undefined the same as null, and the type stays uniform with them.
  return ["k8s:listPoll", clusterName, namespace ?? CLUSTER_SCOPE_KEY, group, resourcePlural, fieldSelector, limit];
}

export function getK8sGitServerSecretRefSupportQueryCacheKey(clusterName: string): string[] {
  return ["k8s:gitServerSecretRefSupport", clusterName];
}
