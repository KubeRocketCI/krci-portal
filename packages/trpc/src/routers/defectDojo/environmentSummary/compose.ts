import {
  NO_FINDING_COUNTS,
  compareNames,
  hasActiveEnvironmentFindings,
  isRunningEnvironmentContainer,
  runtimeStateOf,
  type EnvironmentApplication,
  type EnvironmentContainer,
  type EnvironmentSummary,
  type SeverityCounts,
} from "@my-project/shared";
import { outageOf } from "../../../clients/defectDojo/index.js";
import { buildRuntimeContainers, namespaceTags, type RuntimeContainerEntry } from "../codebaseFindings/runtime.js";
import { latestDate } from "../codebaseFindings/scans.js";
import { countEach } from "../securityOverview/source.js";
import { groupBy } from "../../../utils/groupBy/index.js";
import type { EnvironmentFacts } from "./facts.js";
import { readRuntime, readRuntimeTests } from "./runtime.js";
import type { EnvironmentSummarySource } from "./source.js";

/** Per codebase of the Stage, by codebase, its first Application by name: the value of the test tag `app`. */
function applicationsOfStage({ applications, cdPipeline, stage }: EnvironmentFacts): [string, string][] {
  const ofStage = (applications ?? [])
    .filter(
      (application) => application.codebase && application.cdPipeline === cdPipeline && application.stage === stage
    )
    .sort((a, b) => compareNames(a.name, b.name));
  const byCodebase = new Map<string, string>();
  for (const { codebase, name } of ofStage) {
    if (codebase && !byCodebase.has(codebase)) {
      byCodebase.set(codebase, name);
    }
  }
  return [...byCodebase].sort(([a], [b]) => compareNames(a, b));
}

function countedTestIds(entry: RuntimeContainerEntry): number[] {
  return entry.state === "running"
    ? [entry.vulnerabilities, entry.secrets].flatMap((report) => (report ? [report.testId] : []))
    : [];
}

function toContainer(entry: RuntimeContainerEntry, countOf: ReadonlyMap<number, SeverityCounts>): EnvironmentContainer {
  const { workload, container, image } = entry;
  if (entry.state !== "running") {
    return { workload, container, image, state: "notRunning" };
  }

  const vulnerabilities = entry.vulnerabilities && (countOf.get(entry.vulnerabilities.testId) ?? NO_FINDING_COUNTS);
  const secrets = entry.secrets && (countOf.get(entry.secrets.testId) ?? NO_FINDING_COUNTS);
  return { workload, container, image, state: "running", date: entry.date, vulnerabilities, secrets };
}

function toApplication(codebase: string, containers: EnvironmentContainer[]): EnvironmentApplication {
  const running = containers.filter(isRunningEnvironmentContainer);
  return {
    codebase,
    lastUpload: latestDate(running.map(({ date }) => date)),
    state: runtimeStateOf({
      containers: containers.length,
      running: running.length,
      hasFindings: running.some(hasActiveEnvironmentFindings),
    }),
    containers,
  };
}

/**
 * The workloads of the Stage's namespace: the namespace product with its counts, and per codebase of the Stage the
 * containers of its Application with the counts of their open tests. Any failed read makes the whole summary
 * unreachable or not configured: no partial data.
 */
export async function composeEnvironmentSummary(
  source: EnvironmentSummarySource,
  facts: EnvironmentFacts
): Promise<EnvironmentSummary> {
  try {
    const tags = namespaceTags(facts);
    const tests = await readRuntimeTests(source, tags);
    if (tests.length === 0) {
      return { state: "noScanData" };
    }

    const containers = buildRuntimeContainers(tests);
    const byApp = groupBy(
      containers,
      (entry) => entry.app,
      (entry) => entry
    );
    const containersOfCodebase = applicationsOfStage(facts).map(
      ([codebase, app]) => [codebase, byApp.get(app) ?? []] as const
    );
    const counted = containersOfCodebase.flatMap(([, entries]) => entries.flatMap(countedTestIds));

    const [runtime, cellCounts] = await Promise.all([
      readRuntime(source, tags, tests),
      countEach(
        source,
        counted.map((testId) => ({ testId })),
        { state: "active", testExists: true }
      ),
    ]);
    const countOf = new Map(counted.map((testId, index) => [testId, cellCounts[index]]));

    const applicationsWithCodebase =
      facts.applications &&
      new Set(facts.applications.flatMap((application) => (application.codebase ? [application.name] : [])));
    const running = containers.filter((entry) => entry.state === "running");

    return {
      state: "data",
      place: { cluster: facts.clusterName, namespace: facts.namespace },
      runtime,
      containers: {
        scanned: running.length,
        withoutCodebase:
          applicationsWithCodebase &&
          running.filter((entry) => entry.app === null || !applicationsWithCodebase.has(entry.app)).length,
        notRunning: containers.length - running.length,
      },
      applications:
        facts.applications &&
        containersOfCodebase.map(([codebase, entries]) =>
          toApplication(
            codebase,
            entries.map((entry) => toContainer(entry, countOf))
          )
        ),
    };
  } catch (error) {
    return outageOf(error);
  }
}
