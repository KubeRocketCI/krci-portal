import { createHash } from "node:crypto";
import {
  CODEBASE_SCAN_LEVELS,
  NO_FINDING_COUNTS,
  compareNames,
  type CodebaseScanLevel,
  type OverviewCodebase,
  type SecurityOverviewCodebases,
  type SecurityOverviewCodebasesRequest,
  type SeverityCounts,
} from "@my-project/shared";
import { dataOf, isOutage, type DefectDojoResult } from "../../../clients/defectDojo/index.js";
import { groupBy } from "../../../utils/groupBy/index.js";
import { compareScans, createOwnImageMatcher, newestScans, type NewestScan } from "../codebaseFindings/scans.js";
import { TAG_KEY, formatTag, tagValue } from "../codebaseFindings/tags.js";
import { sortedUnique } from "../platformFindings/facts.js";
import { createOverviewCache } from "./cache.js";
import { countEach, type SecurityOverviewSource } from "./source.js";
import { countedBranches, type TenantFacts } from "./tenantFacts.js";

/** A scan of the counted branch, counted in the state. */
export interface CountedScan {
  scan: NewestScan;
  counts: SeverityCounts;
}

/**
 * What the Codebases part reads from DefectDojo: each codebase tag of the tenant's CI tests that has a scan on any
 * branch, with the scans of its counted branch only (none for a codebase without one).
 */
export interface CodebasesPart {
  codebases: { codebase: string; scans: CountedScan[] }[];
}

async function readCodebasesPart(
  source: SecurityOverviewSource,
  namespace: string,
  state: SecurityOverviewCodebasesRequest["state"],
  branches: ReadonlyMap<string, string>
): Promise<DefectDojoResult<CodebasesPart>> {
  const tests = dataOf(await source.listTests({ tags: [formatTag(TAG_KEY.tenant, namespace)] })) ?? [];
  // A codebase tag without a value names no project.
  const testsByCodebase = groupBy(
    tests,
    (test) => tagValue(test.tags, TAG_KEY.codebase) || null,
    (test) => test
  );
  const codebases = [...testsByCodebase].flatMap(([codebase, codebaseTests]) => {
    const scans = newestScans(codebaseTests);
    const branch = branches.get(codebase);
    return scans.length === 0 ? [] : [{ codebase, scans: scans.filter(({ ref }) => ref.branch === branch) }];
  });
  if (codebases.length === 0) {
    return { state: "noScanData" };
  }

  const scans = codebases.flatMap((codebase) => codebase.scans);
  // The tests come from a list: they exist, so a count of zero is a clean scan.
  const counts = await countEach(
    source,
    scans.map(({ testId }) => ({ testId })),
    { state, testExists: true }
  );
  const countOf = new Map(scans.map(({ testId }, index) => [testId, counts[index]]));

  return {
    state: "data",
    data: {
      codebases: codebases.map(({ codebase, scans: codebaseScans }) => ({
        codebase,
        scans: codebaseScans.map((scan) => ({ scan, counts: countOf.get(scan.testId) ?? NO_FINDING_COUNTS })),
      })),
    },
  };
}

const codebasesCache = createOverviewCache<CodebasesPart>();

/** Equal maps give one digest whatever the order they were read in. */
function digestOf(branches: ReadonlyMap<string, string>): string {
  const entries = [...branches].sort(([a], [b]) => compareNames(a, b));
  return createHash("sha256").update(JSON.stringify(entries)).digest("hex");
}

/**
 * The Codebases part of DefectDojo for the tenant `namespace`, the scans of `branches` counted. Callers who read the
 * same Codebases share one value: the key holds a digest of `branches`.
 */
export function loadCodebasesPart(
  source: SecurityOverviewSource,
  namespace: string,
  state: SecurityOverviewCodebasesRequest["state"],
  branches: ReadonlyMap<string, string>
): Promise<DefectDojoResult<CodebasesPart>> {
  return codebasesCache.read(`${source.cacheScope}\n${state}\n${namespace}\n${digestOf(branches)}`, () =>
    readCodebasesPart(source, namespace, state, branches)
  );
}

// Every scan is of the default branch: the branch orders none of them.
const compareDefaultBranchScans = compareScans([]);

function levelRank(level: CodebaseScanLevel): number {
  return CODEBASE_SCAN_LEVELS.indexOf(level);
}

/** A project with the counted scans of its default branch. Whose image a scan is stays unknown without the image streams. */
function toOverviewCodebase(facts: TenantFacts, codebase: string, scans: readonly CountedScan[]): OverviewCodebase {
  const defaultBranch = facts.defaultBranches?.get(codebase) ?? null;
  const ownImageNames = facts.ownImageNames;
  const isOwnImage = ownImageNames && createOwnImageMatcher({ ownImageNames: ownImageNames.get(codebase) ?? [] });

  return {
    codebase,
    known: defaultBranch !== null,
    defaultBranch,
    scans: scans
      .map(({ scan, counts }) => ({
        ref: scan.ref,
        ownImage: isOwnImage ? isOwnImage(scan.ref.image) : null,
        version: scan.version,
        date: scan.date,
        testUrl: scan.testUrl,
        counts,
      }))
      .sort((a, b) => levelRank(a.ref.level) - levelRank(b.ref.level) || compareDefaultBranchScans(a, b)),
  };
}

/** Every project by name: the codebases of the tenant's CI tests and the Codebases the caller can read. */
export function toSecurityOverviewCodebases(
  facts: TenantFacts,
  part: DefectDojoResult<CodebasesPart>
): SecurityOverviewCodebases {
  if (isOutage(part)) {
    return part;
  }
  const scanned = new Map(
    part.state === "data" ? part.data.codebases.map((entry) => [entry.codebase, entry.scans]) : []
  );
  const names = sortedUnique([...scanned.keys(), ...(facts.defaultBranches?.keys() ?? [])]);
  if (names.length === 0) {
    return { state: "noScanData" };
  }
  return { state: "data", codebases: names.map((name) => toOverviewCodebase(facts, name, scanned.get(name) ?? [])) };
}

/**
 * The answer of `getSecurityOverviewCodebases` for the Codebases the caller reads: the scans of each project's counted
 * branch from DefectDojo, through the cache.
 */
export async function readSecurityOverviewCodebases(
  source: SecurityOverviewSource,
  facts: TenantFacts,
  { namespace, state }: SecurityOverviewCodebasesRequest
): Promise<SecurityOverviewCodebases> {
  return toSecurityOverviewCodebases(facts, await loadCodebasesPart(source, namespace, state, countedBranches(facts)));
}
