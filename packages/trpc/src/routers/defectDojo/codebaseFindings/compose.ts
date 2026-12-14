import {
  NO_FINDING_COUNTS,
  hasActiveFindings,
  hasActiveRuntimeFindings,
  runtimeStateOf,
  scanRefKey,
  totalOf,
  type CodebaseFindings,
  type CodebaseLevel,
  type CodebaseScan,
  type CodebaseScanRef,
  type RuntimeContainer,
  type RuntimeContainerRef,
  type RuntimeEnvironment,
  type RuntimeLevel,
  type ScanFinding,
  type ScanFindings,
  type ScanFindingsRequest,
  type ScanRef,
  type SeverityCounts,
} from "@my-project/shared";
import {
  dataOf,
  outageOf,
  type DefectDojoFinding,
  type DefectDojoTest,
  type DefectDojoTestsFilter,
} from "../../../clients/defectDojo/index.js";
import { mapWithConcurrency } from "../../../utils/mapWithConcurrency/index.js";
import { otherBranchesOf, type CodebaseBranchFacts, type CodebaseEnvironment, type CodebaseFacts } from "./facts.js";
import {
  buildRuntimeContainers,
  runtimeReportTests,
  runtimeTestsFilter,
  type RuntimeContainerEntry,
  type RuntimeReportTest,
} from "./runtime.js";
import { buildScans, ciTestTags, createOwnImageMatcher, latestDate, scanTestsFilter, type ScanEntry } from "./scans.js";
import type { CodebaseFindingsSource } from "./source.js";

/** Tests counted at once, and Environments listed at once: a codebase with many scans does not flood DefectDojo. */
export const COUNT_CONCURRENCY = 6;

async function readTests(source: CodebaseFindingsSource, filter: DefectDojoTestsFilter): Promise<DefectDojoTest[]> {
  return dataOf(await source.listTests(filter)) ?? [];
}

async function readScans(
  source: CodebaseFindingsSource,
  facts: CodebaseBranchFacts,
  filter: DefectDojoTestsFilter
): Promise<ScanEntry[]> {
  return buildScans(facts, await readTests(source, filter));
}

/** The scans of `branches`, from one read of every CI test of the codebase. */
export function readBranchScans(
  source: CodebaseFindingsSource,
  facts: CodebaseBranchFacts,
  branches: string[]
): Promise<ScanEntry[]> {
  return readScans(source, { ...facts, branches }, { tags: ciTestTags(facts) });
}

/** The scans of the default branch; none, and no request, when no CodebaseBranch has the default branch. */
function readDefaultBranchScans(source: CodebaseFindingsSource, facts: CodebaseBranchFacts): Promise<ScanEntry[]> {
  const { defaultBranch } = facts;
  return defaultBranch === null
    ? Promise.resolve([])
    : readScans(source, facts, { tags: ciTestTags(facts), branchTag: defaultBranch });
}

interface EnvironmentContainers {
  environment: CodebaseEnvironment;
  containers: RuntimeContainerEntry[];
}

/** The containers of each Environment of the codebase, in the order of the facts. */
function readEnvironmentContainers(
  source: CodebaseFindingsSource,
  facts: CodebaseFacts
): Promise<EnvironmentContainers[]> {
  const isOwnImage = createOwnImageMatcher(facts);
  return mapWithConcurrency(facts.environments, COUNT_CONCURRENCY, async (environment) => ({
    environment,
    containers: buildRuntimeContainers(await readTests(source, runtimeTestsFilter(environment)), isOwnImage),
  }));
}

export interface CodebaseTargets {
  scans: ScanEntry[];
  environmentContainers: EnvironmentContainers[];
  targets: { testId: number }[];
}

/** The reads that the "Security Findings" tab and the security line share: the same requests for both. */
export async function readCodebaseTargets(
  source: CodebaseFindingsSource,
  facts: CodebaseFacts
): Promise<CodebaseTargets> {
  const [scans, environmentContainers] = await Promise.all([
    readDefaultBranchScans(source, facts),
    readEnvironmentContainers(source, facts),
  ]);
  const targets = [
    ...scans,
    ...environmentContainers.flatMap(({ containers }) => containers.flatMap(runtimeReportTests)),
  ];
  return { scans, environmentContainers, targets };
}

export async function countAll<T extends { testId: number }, R>(
  items: readonly T[],
  count: (item: T) => Promise<R>
): Promise<Map<number, R>> {
  const counted = await mapWithConcurrency(items, COUNT_CONCURRENCY, count);
  return new Map(items.map(({ testId }, index) => [testId, counted[index]]));
}

/**
 * The active findings of one listed test by severity. The test is known to exist, so zero counts are a clean test.
 * `null`: the client answered no scan data.
 */
export async function countActive(source: CodebaseFindingsSource, testId: number): Promise<SeverityCounts | null> {
  return dataOf(await source.getSeverityCounts({ testId }, { state: "active", testExists: true }))?.severity ?? null;
}

interface TestCount {
  /** Active findings by severity. */
  counts: SeverityCounts;
  /** Findings that are not active: mitigated, false positive, out of scope, risk accepted. */
  triaged: number;
}

type CountOf = ReadonlyMap<number, TestCount | null>;

/**
 * Counts one test, by severity. The counts of all states come first: they give the triaged findings, and where every
 * finding is active they are the active counts as well; only a test with active and triaged findings asks a second
 * time, for its active findings by severity. `null`: the client answered no scan data.
 */
async function countTest(source: CodebaseFindingsSource, testId: number): Promise<TestCount | null> {
  // The test comes from a list: it exists, so a count of zero is a clean test.
  const all = dataOf(await source.getSeverityCounts({ testId }, { state: "any", testExists: true }));
  if (all === null) {
    return null;
  }

  let counts: SeverityCounts | null = all.severity;
  if (all.active === 0) {
    counts = NO_FINDING_COUNTS;
  } else if (all.active !== all.total) {
    counts = await countActive(source, testId);
  }
  return counts && { counts, triaged: all.total - all.active };
}

export function countTests<T extends { testId: number }>(
  source: CodebaseFindingsSource,
  items: readonly T[]
): Promise<CountOf> {
  return countAll(items, ({ testId }) => countTest(source, testId));
}

/** The scans with their counts; a scan whose test DefectDojo no longer holds is left out. */
export function toCodebaseScans(scans: readonly ScanEntry[], countOf: CountOf): CodebaseScan[] {
  return scans.flatMap(({ ref, ownImage, version, date, testId, testUrl, productUrl }) => {
    const count = countOf.get(testId);
    return count
      ? [{ ref, ownImage, version, date, counts: count.counts, triaged: count.triaged, testUrl, productUrl }]
      : [];
  });
}

function toLevel(scans: CodebaseScan[]): CodebaseLevel {
  if (scans.length === 0) {
    return { state: "noScanData", scans, lastUpload: null };
  }

  const hasActiveFinding = scans.some((scan) => hasActiveFindings(scan.counts));
  return { state: hasActiveFinding ? "data" : "clean", scans, lastUpload: latestDate(scans.map((scan) => scan.date)) };
}

function toVulnerabilities(report: RuntimeReportTest | null, countOf: CountOf) {
  const count = report && countOf.get(report.testId);
  return report && count ? { counts: count.counts, triaged: count.triaged, testUrl: report.testUrl } : null;
}

function toSecrets(report: RuntimeReportTest | null, countOf: CountOf) {
  const count = report && countOf.get(report.testId);
  // The total of the counts: read through a cache, the two counts of a test can be of different moments, and the tab
  // shows this number beside the counts.
  return report && count
    ? { counts: count.counts, active: totalOf(count.counts), triaged: count.triaged, testUrl: report.testUrl }
    : null;
}

function toRuntimeContainer({ app: _app, ...container }: RuntimeContainerEntry, countOf: CountOf): RuntimeContainer {
  if (container.state !== "running") {
    return container;
  }

  return {
    ...container,
    vulnerabilities: toVulnerabilities(container.vulnerabilities, countOf),
    secrets: toSecrets(container.secrets, countOf),
  };
}

function toRuntimeLevel(environments: RuntimeEnvironment[]): RuntimeLevel {
  const containers = environments.flatMap((environment) => environment.containers);
  const running = containers.flatMap((container) => (container.state === "running" ? [container] : []));
  return {
    state: runtimeStateOf({
      containers: containers.length,
      running: running.length,
      hasFindings: running.some(hasActiveRuntimeFindings),
    }),
    environments,
    lastUpload: latestDate(running.map((container) => container.date)),
  };
}

/**
 * The three levels of the tab for a codebase: Code and Image of the default branch, with the names of the other
 * branches, and every Environment at Runtime. Any failed read makes the whole result unreachable or not configured: no
 * partial data.
 */
export async function composeCodebaseFindings(
  source: CodebaseFindingsSource,
  facts: CodebaseFacts
): Promise<CodebaseFindings> {
  try {
    const { scans, environmentContainers, targets } = await readCodebaseTargets(source, facts);
    const countOf = await countTests(source, targets);

    const countedScans = toCodebaseScans(scans, countOf);
    const environments = environmentContainers.map(
      ({ environment: { cdPipeline, stage, clusterName, namespace }, containers }) => ({
        cdPipeline,
        stage,
        clusterName,
        namespace,
        containers: containers.map((container) => toRuntimeContainer(container, countOf)),
      })
    );

    return {
      state: "data",
      defaultBranch: facts.defaultBranch,
      otherBranches: otherBranchesOf(facts),
      levels: {
        code: toLevel(countedScans.filter((scan) => scan.ref.level === "code")),
        image: toLevel(countedScans.filter((scan) => scan.ref.level === "image")),
        runtime: toRuntimeLevel(environments),
      },
    };
  } catch (error) {
    return outageOf(error);
  }
}

export function toScanFinding(finding: DefectDojoFinding): ScanFinding {
  return {
    title: finding.title,
    severity: finding.severity,
    active: finding.active,
    mitigated: finding.mitigated,
    falsePositive: finding.falsePositive,
    outOfScope: finding.outOfScope,
    riskAccepted: finding.riskAccepted,
    underReview: finding.underReview,
    date: finding.date,
    componentName: finding.componentName,
    componentVersion: finding.componentVersion,
    vulnerabilityIds: finding.vulnerabilityIds,
    filePath: finding.filePath,
    line: finding.line,
    fixAvailable: finding.fixAvailable,
    fixVersion: finding.fixVersion,
    url: finding.url,
  };
}

/** The test of a CI scan. The scan is found among the scans of the codebase, so a branch without a CodebaseBranch has none. */
async function findScanTestId(
  source: CodebaseFindingsSource,
  facts: CodebaseFacts,
  scan: CodebaseScanRef
): Promise<number | null> {
  const filter = scanTestsFilter(facts, scan);
  if (filter === null) {
    return null;
  }

  const scans = await readScans(source, facts, filter);
  return scans.find((candidate) => scanRefKey(candidate.ref) === scanRefKey(scan))?.testId ?? null;
}

/**
 * The Environment is one of the codebase, the container one of its tests: the cluster, namespace and Application come
 * from Kubernetes, never from the request.
 */
async function findRuntimeTestId(
  source: CodebaseFindingsSource,
  facts: CodebaseFacts,
  scan: RuntimeContainerRef
): Promise<number | null> {
  const environment = facts.environments.find(
    (candidate) => candidate.cdPipeline === scan.cdPipeline && candidate.stage === scan.stage
  );
  if (environment === undefined) {
    return null;
  }

  const tests = await readTests(source, runtimeTestsFilter(environment, scan));
  const container = buildRuntimeContainers(tests).find(
    (candidate) => candidate.workload === scan.workload && candidate.container === scan.container
  );
  const report = container && runtimeReportTests(container).find(({ reportKind }) => reportKind === scan.reportKind);
  return report?.testId ?? null;
}

function findTestId(source: CodebaseFindingsSource, facts: CodebaseFacts, scan: ScanRef): Promise<number | null> {
  return scan.level === "runtime" ? findRuntimeTestId(source, facts, scan) : findScanTestId(source, facts, scan);
}

/** One page of the findings of a scan or of a container report, most severe first. */
export async function readScanFindings(
  source: CodebaseFindingsSource,
  facts: CodebaseFacts,
  request: ScanFindingsRequest
): Promise<ScanFindings> {
  try {
    const testId = await findTestId(source, facts, request.scan);
    if (testId === null) {
      return { state: "noScanData" };
    }

    const page = dataOf(
      await source.listFindings({
        scope: { testId },
        state: request.showTriaged ? "any" : "active",
        severities: request.severity ? [request.severity] : [],
        limit: request.pageSize,
        offset: request.page * request.pageSize,
      })
    );

    return page === null
      ? { state: "noScanData" }
      : { state: "data", total: page.total, findings: page.findings.map(toScanFinding) };
  } catch (error) {
    return outageOf(error);
  }
}
