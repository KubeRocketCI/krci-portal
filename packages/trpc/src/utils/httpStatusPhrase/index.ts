import { STATUS_CODES } from "node:http";

/**
 * Fallback `error.message` when an HTTP status has no canonical phrase.
 * Shared with `restErrorResponse` (apps/server/src/config/rest-errors.ts).
 */
export const UNKNOWN_ERROR_PHRASE = "Unknown error";

/** Node has no phrase for 499. */
export function httpStatusPhrase(status: number): string {
  if (status === 499) return "Client Closed Request";
  return STATUS_CODES[status] ?? UNKNOWN_ERROR_PHRASE;
}
