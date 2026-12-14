import {
  OutageFound,
  isOutage,
  outageOf,
  type DefectDojoResult,
  type DefectDojoScope,
  type DefectDojoSeverityCounts,
} from "../../../clients/defectDojo/index.js";
import { TtlCache } from "../../../utils/ttlCache/index.js";
import type { SecurityOverviewSource } from "./source.js";

/** How long one read of DefectDojo serves every caller. */
export const SECURITY_OVERVIEW_CACHE_TTL_MS = 60_000;

const SECURITY_OVERVIEW_CACHE_MAX_ENTRIES = 16;

/**
 * The most counts kept at once; beyond it the oldest stored goes first. One entry is the answer to one count: a total,
 * an active count and a count per severity.
 */
const COUNT_CACHE_MAX_ENTRIES = 5_000;

const caches: { clear(): void }[] = [];

export interface OverviewCache<T> {
  /**
   * The result of `read` under `key`, read once per TTL for every caller. An outage, returned or thrown as
   * `OutageFound`, is answered and never kept.
   */
  read(key: string, read: () => Promise<DefectDojoResult<T>>): Promise<DefectDojoResult<T>>;
}

/**
 * A cache of DefectDojo reads: a part of the overview, or the counts of one scope. One value serves every caller whose
 * key matches: the portal reads DefectDojo with one token, and a read that depends on what the caller reads in
 * Kubernetes puts that in its key.
 */
export function createOverviewCache<T>(maxEntries = SECURITY_OVERVIEW_CACHE_MAX_ENTRIES): OverviewCache<T> {
  const cache = new TtlCache<DefectDojoResult<T>>({ ttlMs: SECURITY_OVERVIEW_CACHE_TTL_MS, maxEntries });
  caches.push(cache);

  return {
    async read(key, read) {
      try {
        return await cache.getOrLoad(key, async () => {
          const result = await read();
          if (isOutage(result)) {
            throw new OutageFound(result);
          }
          return result;
        });
      } catch (error) {
        return outageOf(error);
      }
    },
  };
}

const countCache = createOverviewCache<DefectDojoSeverityCounts>(COUNT_CACHE_MAX_ENTRIES);

/** The same products asked in another order are the same count. */
function withSortedProductIds(scope: DefectDojoScope): DefectDojoScope {
  return "productIds" in scope ? { ...scope, productIds: [...scope.productIds].sort((a, b) => a - b) } : scope;
}

/**
 * `source` with `getSeverityCounts` read through one cache: the callers and the procedures that ask for the same count
 * within `SECURITY_OVERVIEW_CACHE_TTL_MS` share one read of it. The procedures of an Environment pass their source as
 * it is: its findings are read on every load.
 *
 * The cache lives in one server process: each replica reads for itself. A count already read shows a triage or a
 * reimport up to the TTL later; the Code and Image part of the Security overview, kept as a whole for the same time,
 * up to twice that. Two counts of one test are two entries, read up to the TTL apart: until the older one expires
 * they can disagree on a finding triaged in between.
 */
export function withCountCache(source: SecurityOverviewSource): SecurityOverviewSource {
  return {
    // Named one by one: a spread takes neither the methods nor the `cacheScope` getter of the client, a class, and a
    // method taken off it loses its `this`.
    cacheScope: source.cacheScope,
    listProductsWithTagText: (...args) => source.listProductsWithTagText(...args),
    listTests: (...args) => source.listTests(...args),
    listFindings: (...args) => source.listFindings(...args),
    // Every option changes the answer: a test that does not exist answers `noScanData`, or zero counts when
    // `testExists` is set.
    getSeverityCounts: (scope, options) =>
      countCache.read(JSON.stringify([source.cacheScope, withSortedProductIds(scope), options]), () =>
        source.getSeverityCounts(scope, options)
      ),
  };
}

export function clearSecurityOverviewCache(): void {
  caches.forEach((cache) => cache.clear());
}
