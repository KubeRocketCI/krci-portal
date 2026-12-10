import { invalidInputError } from "../../utils/restErrorReason/index.js";

export function defaultNamespace(): string {
  const namespace = process.env.DEFAULT_CLUSTER_NAMESPACE;
  if (namespace) return namespace;
  throw invalidInputError(
    "namespace",
    "is required: the Portal has no default namespace",
    "namespace is required: DEFAULT_CLUSTER_NAMESPACE is not set"
  );
}
