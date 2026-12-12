import type { TRPCContext } from "../../context/types.js";
import { invalidInputError } from "../../utils/restErrorReason/index.js";
import { toPublicApiError } from "./apiErrors.js";

export function defaultNamespace(): string {
  const namespace = process.env.DEFAULT_CLUSTER_NAMESPACE;
  if (namespace) return namespace;
  throw invalidInputError(
    "namespace",
    "is required: the Portal has no default namespace",
    "namespace is required: DEFAULT_CLUSTER_NAMESPACE is not set"
  );
}

/** Throws the public `invalid_input` error: for a procedure with no `toPublicApiError` of its own. */
export function namespaceOrDefault(namespace: string | undefined, ctx: Pick<TRPCContext, "req">): string {
  if (namespace !== undefined) return namespace;
  try {
    return defaultNamespace();
  } catch (error) {
    throw toPublicApiError(error, ctx, "PipelineRun namespace refused");
  }
}
