import { STATUS_CODES } from "node:http";
import { K8sApiError } from "@my-project/shared";

/**
 * A `K8sApiError` of the shared copy that this package imports. A test outside
 * the package resolves another copy of the shared package, and `instanceof`
 * fails across copies.
 */
export function k8sApiError(statusCode: number, responseBody = ""): K8sApiError {
  return new K8sApiError(statusCode, STATUS_CODES[statusCode] ?? "", responseBody);
}
