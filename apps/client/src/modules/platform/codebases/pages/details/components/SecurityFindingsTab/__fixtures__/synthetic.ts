// SYNTHETIC data: derived from the recording of the testbed, not recorded from it. Only for states the testbed does not
// hold.
import {
  CODEBASE_BRANCH_PAGE_SIZE,
  CODEBASE_SCAN_LEVELS,
  DEFECTDOJO_MAX_PAGE_SIZE,
  DEFECTDOJO_SEVERITIES,
  NO_FINDING_COUNTS,
  type CodebaseLevel,
  type CodebaseScan,
  type RuntimeContainer,
  type RuntimeEnvironment,
  type RuntimeLevel,
  type ScanFinding,
  type ScanFindings,
  type ScanRef,
} from "@my-project/shared";
import type { FindingsData } from "../levels";
import { recordedCodebase, TESTBED_NAMESPACE, type RecordedCodebase } from "./seed";

function recordedTestGoApp(): RecordedCodebase & { summary: FindingsData } {
  const recorded = recordedCodebase("testGoApp");
  if (recorded.summary.state !== "data") {
    throw new Error("The recording of test-go-app holds no data");
  }
  return { ...recorded, summary: recorded.summary };
}

/** The recording of test-go-app with its answer changed: the pages of findings stay. */
export function syntheticFindings(change: (summary: FindingsData) => FindingsData): RecordedCodebase {
  const recorded = recordedTestGoApp();
  return { ...recorded, summary: change(recorded.summary) };
}

export function syntheticTestGoApp(change: (runtime: RuntimeLevel) => RuntimeLevel): RecordedCodebase {
  return syntheticFindings((summary) => ({
    ...summary,
    levels: { ...summary.levels, runtime: change(summary.levels.runtime) },
  }));
}

/** The first running container of the recording that has a vulnerability report. */
function runningWithReport(summary: FindingsData) {
  const container = summary.levels.runtime.environments
    .flatMap((environment) => environment.containers)
    .find((candidate) => candidate.state === "running" && candidate.vulnerabilities);
  if (container?.state !== "running" || !container.vulnerabilities) {
    throw new Error("The recording holds no running container with a vulnerability report");
  }
  return { container, vulnerabilities: container.vulnerabilities };
}

const cleanScans = (level: CodebaseLevel): CodebaseLevel => ({
  ...level,
  state: level.scans.length > 0 ? "clean" : level.state,
  scans: level.scans.map((scan) => ({ ...scan, counts: NO_FINDING_COUNTS })),
});

/** Every scan of the default branch and every running container without an active finding, and so are their pages. */
export function syntheticAllClean(): RecordedCodebase {
  const recorded = recordedTestGoApp();
  const { code, image, runtime } = recorded.summary.levels;
  return {
    ...recorded,
    summary: {
      ...recorded.summary,
      levels: { code: cleanScans(code), image: cleanScans(image), runtime: syntheticNoActiveFindings(runtime) },
    },
    scanFindings: recorded.scanFindings.map(({ input }) => ({ input, output: syntheticFindingsPage(0, 0) })),
  };
}

/** An Environment whose namespace is not named after its Deployment and Environment, with a container of findings. */
export function syntheticCustomNamespace(summary: FindingsData): FindingsData {
  const running = runningWithReport(summary).container;
  const shadow: RuntimeEnvironment = {
    cdPipeline: "demo",
    stage: "shadow",
    clusterName: "in-cluster",
    namespace: "team-sandbox",
    containers: [running],
  };
  const { runtime } = summary.levels;
  return {
    ...summary,
    levels: { ...summary.levels, runtime: { ...runtime, environments: [...runtime.environments, shadow] } },
  };
}

const CORE_OTHER_BRANCHES = 70;
const CORE_IMAGES = ["registry.example.test/shop/app", "registry.example.test/shop/worker", "docker.io/library/redis"];

const sameRef = (a: ScanRef, b: ScanRef) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The volume of a large installation: many other branches, the own scans of the recording for each of three images of
 * the default branch, and several Environments, each running the first of them with counts of its own. The pages of
 * findings of the recording are copied to the new scans and containers, and the first page of other branches holds
 * branches without a scan.
 */
export function syntheticCoreVolume(): RecordedCodebase {
  const recorded = recordedTestGoApp();
  const { summary } = recorded;
  const own = summary.levels.image.scans.filter((scan) => scan.ownImage);
  const scans: CodebaseScan[] = CORE_IMAGES.flatMap((image, index) =>
    own.map((scan) => ({
      ...scan,
      ref: { ...scan.ref, image },
      ownImage: index < 2,
      counts: { ...scan.counts, High: scan.counts.High + index },
    }))
  );
  const { container: template, vulnerabilities } = runningWithReport(summary);
  const templatePlace = summary.levels.runtime.environments.find(({ containers }) => containers.includes(template));
  if (!templatePlace) throw new Error("The running container of the recording has no Environment");

  const environments: RuntimeEnvironment[] = ["dev", "qa", "uat", "staging", "prod", "dr"].map((stage, index) => ({
    cdPipeline: "shop",
    stage,
    clusterName: index < 4 ? "in-cluster" : "remote-cluster",
    namespace: `shop-${stage}`,
    containers: [
      {
        ...template,
        image: CORE_IMAGES[0],
        vulnerabilities: { ...vulnerabilities, counts: { ...vulnerabilities.counts, High: index, Medium: 6 - index } },
      },
    ],
  }));
  const otherBranches = Array.from(
    { length: CORE_OTHER_BRANCHES },
    (_, index) => `feature-${String(index).padStart(2, "0")}`
  );

  const scanPages = scans.flatMap((scan) => {
    const original = own.find(({ ref }) => ref.scanner === scan.ref.scanner);
    return recorded.scanFindings
      .filter(({ input }) => original && sameRef(input.scan, original.ref))
      .map(({ input, output }) => ({ input: { ...input, scan: scan.ref }, output }));
  });
  const containerPages = environments.flatMap(({ cdPipeline, stage }) =>
    recorded.scanFindings.flatMap(({ input, output }) =>
      input.scan.level === "runtime" &&
      input.scan.cdPipeline === templatePlace.cdPipeline &&
      input.scan.stage === templatePlace.stage &&
      input.scan.container === template.container
        ? [{ input: { ...input, scan: { ...input.scan, cdPipeline, stage } }, output }]
        : []
    )
  );
  const codebase = { namespace: TESTBED_NAMESPACE, name: "test-go-app" };

  return {
    summary: {
      ...summary,
      otherBranches,
      levels: {
        ...summary.levels,
        image: { ...summary.levels.image, state: "data", scans },
        runtime: { ...summary.levels.runtime, state: "data", environments },
      },
    },
    branchFindings: CODEBASE_SCAN_LEVELS.map((level) => ({
      input: { ...codebase, level, page: 0 },
      output: {
        state: "data" as const,
        branches: otherBranches.slice(0, CODEBASE_BRANCH_PAGE_SIZE).map((branch) => ({ branch, scans: [] })),
        hasMore: true,
      },
    })),
    scanFindings: [...scanPages, ...containerPages],
  };
}

function mapContainers(runtime: RuntimeLevel, map: (container: RuntimeContainer) => RuntimeContainer): RuntimeLevel {
  return {
    ...runtime,
    environments: runtime.environments.map((environment) => ({
      ...environment,
      containers: environment.containers.map(map),
    })),
  };
}

/** Every container closed: the level says "Not running". */
export function syntheticAllNotRunning(runtime: RuntimeLevel): RuntimeLevel {
  return {
    ...mapContainers(runtime, ({ workload, container, image, ownImage, productUrl }) => ({
      state: "notRunning",
      workload,
      container,
      image,
      ownImage,
      productUrl,
    })),
    state: "notRunning",
    lastUpload: null,
  };
}

/** Running containers without an active vulnerability or secret: the level is clean. */
function syntheticNoActiveFindings(runtime: RuntimeLevel): RuntimeLevel {
  return {
    ...mapContainers(runtime, (container) =>
      container.state === "running"
        ? {
            ...container,
            vulnerabilities: container.vulnerabilities && { ...container.vulnerabilities, counts: NO_FINDING_COUNTS },
            secrets: container.secrets && { ...container.secrets, counts: NO_FINDING_COUNTS, active: 0 },
          }
        : container
    ),
    state: "clean",
  };
}

/** Containers of images that are none of the own image: no Environment runs it. */
export function syntheticOtherImages(runtime: RuntimeLevel): RuntimeLevel {
  return mapContainers(runtime, (container) => ({ ...container, image: "docker.io/library/other", ownImage: false }));
}

export const SYNTHETIC_COMPONENT_COUNT = 12;

/**
 * A page of `count` active findings of a scan that holds `total`, spread over `SYNTHETIC_COMPONENT_COUNT`
 * components named `synthetic-pkg-N`.
 */
export function syntheticFindingsPage(total: number, count = DEFECTDOJO_MAX_PAGE_SIZE): ScanFindings {
  const findings = Array.from({ length: count }, (_, index): ScanFinding => {
    const severity = DEFECTDOJO_SEVERITIES[Math.min(Math.floor(index / 25), DEFECTDOJO_SEVERITIES.length - 1)];

    return {
      title: `CVE-2098-${String(index).padStart(5, "0")}`,
      severity,
      active: true,
      mitigated: false,
      falsePositive: false,
      outOfScope: false,
      riskAccepted: false,
      underReview: false,
      date: null,
      componentName: `synthetic-pkg-${index % SYNTHETIC_COMPONENT_COUNT}`,
      componentVersion: "1.0.0",
      vulnerabilityIds: [`CVE-2098-${String(index).padStart(5, "0")}`],
      filePath: null,
      line: null,
      fixAvailable: true,
      fixVersion: null,
      url: `https://defectdojo.example.test/finding/synthetic-${index}`,
    };
  });

  return { state: "data", total, findings };
}
