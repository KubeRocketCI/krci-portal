import { K8sApiError, K8sResourceConfig } from "@my-project/shared";
import { CLUSTER_SCOPED_CORE_RESOURCES, isCoreKubernetesResource } from "../../constants/index.js";
import { createLabelSelectorString } from "../createLabelSelectorString/index.js";

/**
 * The rule of the API server (`IsValidPathSegmentName`). `fetch` resolves `.` and `..` segments,
 * also `%2e%2e`: `encodeURIComponent` alone does not keep a value in its segment.
 * A manifest field reaches here through a cast: a non-string value is refused.
 */
function pathSegment(value: string): string {
  if (typeof value === "string" && value !== "" && value !== "." && value !== ".." && !/[/%]/.test(value)) {
    try {
      return encodeURIComponent(value);
    } catch {
      // URIError: an unpaired surrogate.
    }
  }
  // The constructor text says the request failed; none is sent.
  const error = new K8sApiError(400, "Bad Request", "");
  error.message = "Kubernetes API request refused: a segment of the request path is not valid";
  throw error;
}

/** `/api/<version>` for the core group (""), `/apis/<group>/<version>` otherwise. */
export function apiGroupVersionPath(group: string, version: string): string {
  return group ? `/apis/${pathSegment(group)}/${pathSegment(version)}` : `/api/${pathSegment(version)}`;
}

/** Path of a resource or a collection under the API server root. Throws `K8sApiError` 400 for an invalid segment. */
export const createCustomResourceURL = ({
  resourceConfig,
  namespace,
  labels,
  name,
  subresource,
}: {
  resourceConfig: K8sResourceConfig;
  namespace?: string;
  labels?: Record<string, string>;
  name?: string;
  subresource?: string;
}): string => {
  const { pluralName, kind } = resourceConfig;
  const labelSelectorString = createLabelSelectorString(labels);

  const isNamespaced =
    !resourceConfig.clusterScoped && !CLUSTER_SCOPED_CORE_RESOURCES.has(kind) && kind !== "Namespace";

  // Extract version from either version field or apiVersion field
  const version = resourceConfig.version || resourceConfig.apiVersion?.split("/").pop() || "v1";

  const basePath = apiGroupVersionPath(isCoreKubernetesResource(resourceConfig) ? "" : resourceConfig.group, version);

  const resourceType = pathSegment(pluralName);
  const resourcePath =
    isNamespaced && namespace ? `namespaces/${pathSegment(namespace)}/${resourceType}` : resourceType;

  let path = `${basePath}/${resourcePath}`;

  if (name) {
    path += `/${pathSegment(name)}`;
  }

  if (subresource) {
    path += `/${pathSegment(subresource)}`;
  }

  return labelSelectorString ? `${path}?labelSelector=${encodeURIComponent(labelSelectorString)}` : path;
};
