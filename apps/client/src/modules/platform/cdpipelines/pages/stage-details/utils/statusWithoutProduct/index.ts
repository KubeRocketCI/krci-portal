import type { EnvironmentSummary } from "@my-project/shared";
import type { SecurityStatusValue } from "@/modules/platform/security/components/defectdojo/SecurityStatus/types";

/** What a query of `defectDojo.getEnvironmentSummary` holds: the answer, or the error of the request that failed. */
export interface SummaryAnswer {
  data: EnvironmentSummary | undefined;
  error: { message: string } | null;
}

/** An answer with no namespace product: DefectDojo is not connected or unreachable, or the namespace has no scan data. */
export type SummaryWithoutProduct = Exclude<EnvironmentSummary, { state: "data" }>;

/** The status of the Overview card and of the Applications cells where the answer has no namespace product to read. */
export function statusWithoutProduct(
  data: SummaryWithoutProduct | undefined,
  error: SummaryAnswer["error"]
): SecurityStatusValue {
  if (data === undefined) {
    return error === null ? { state: "loading" } : { state: "loadFailed", message: error.message };
  }
  return { state: data.state };
}
