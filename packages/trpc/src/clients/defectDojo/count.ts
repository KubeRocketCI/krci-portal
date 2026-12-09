import { COUNT_OFFSET } from "./constants.js";
import type { DefectDojoClient } from "./index.js";
import type { DefectDojoFindingsQuery, DefectDojoResult } from "./types.js";

/** What a count of findings is narrowed by: the scope, the state, the scan types and the severities, no page or text. */
export type FindingsCountQuery = Omit<DefectDojoFindingsQuery, "limit" | "offset" | "withTests" | "search">;

/**
 * The number of findings of a query, from one findings request that asks for a single row far past the end: DefectDojo
 * answers with its count and no row, and the request carries no prefetch of the tests. The ids of the Product Type and
 * of the scan types are looked up once for the counts that start together; `noScanData` is the answer of
 * `listFindings` for a scope or a scan type that DefectDojo does not hold.
 */
export async function countFindings(
  source: Pick<DefectDojoClient, "listFindings">,
  query: FindingsCountQuery
): Promise<DefectDojoResult<number>> {
  const result = await source.listFindings({ ...query, limit: 1, offset: COUNT_OFFSET });
  return result.state === "data" ? { state: "data", data: result.data.total } : result;
}
