import type { SecurityStatusValue } from "./types";

export interface FindingsAnswer<Answer> {
  data: Answer | undefined;
  error: { message: string } | null;
}

type AnswerWithoutData = Extract<SecurityStatusValue, { state: "notConfigured" | "unreachable" | "noScanData" }>;

/**
 * The status where the answer has no data to judge: loading until it comes, the request's message when it failed,
 * else the state of the answer. An answer stays when the refetch after it fails.
 */
export function statusWithoutData(
  data: AnswerWithoutData | undefined,
  error: FindingsAnswer<unknown>["error"]
): SecurityStatusValue {
  if (data === undefined) {
    return error === null ? { state: "loading" } : { state: "loadFailed", message: error.message };
  }
  return { state: data.state };
}
