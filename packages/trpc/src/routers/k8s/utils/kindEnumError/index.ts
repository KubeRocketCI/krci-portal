/**
 * Message for a kind outside the workload-action allowlist.
 * Use as `z.enum(KIND_TUPLE, { error: kindEnumError(KIND_TUPLE) })`.
 */
export function kindEnumError(allowedKinds: readonly string[]): () => string {
  return () => `resourceConfig.kind must be one of: ${allowedKinds.join(", ")}`;
}
