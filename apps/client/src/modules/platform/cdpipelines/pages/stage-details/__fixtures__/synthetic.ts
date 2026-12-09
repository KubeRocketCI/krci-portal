// SYNTHETIC data: derived from the recording of the testbed (demo / dev), not recorded from it. Only for states the
// testbed does not hold.
import {
  NO_FINDING_COUNTS,
  TRIAGED_RUNTIME_SCAN_LIMIT,
  environmentSummarySchema,
  isRunningEnvironmentContainer,
  type EnvironmentApplication,
  type EnvironmentSummaryData,
  type EnvironmentSummaryInput,
  type RunningEnvironmentContainer,
  type SeverityCounts,
} from "@my-project/shared";
import {
  HIGH_VOLUME_COUNTS,
  HIGH_VOLUME_SECRETS,
  severityCounts,
} from "@/modules/platform/security/components/shared/__fixtures__/severityCounts";
import { dataOf, recorded, type Answer } from "./seed";

function present<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new Error(`The recording of demo / dev has no ${what}`);
  }
  return value;
}

const DEV = recorded("demo/dev");
const DEV_SUMMARY = dataOf(DEV);
const DEV_RUNTIME = present(DEV_SUMMARY.runtime.state === "data" ? DEV_SUMMARY.runtime : null, "runtime data");
const APPLICATION = present(DEV_SUMMARY.applications?.[0], "Application");
/** test-go-app, the only running container of the Application. */
const RUNNING = present(APPLICATION.containers.find(isRunningEnvironmentContainer), "running container");
/** worker: every test closed. */
const STOPPED = present(
  APPLICATION.containers.find((container) => !isRunningEnvironmentContainer(container)),
  "container that no longer runs"
);

function derived(overrides: Partial<EnvironmentSummaryData>, input: EnvironmentSummaryInput = DEV.input): Answer {
  return { input, summary: environmentSummarySchema.parse({ ...DEV_SUMMARY, ...overrides }) };
}

/** The recorded Application renamed `codebase`, holding exactly `containers`. */
function applicationOf(codebase: string, ...containers: RunningEnvironmentContainer[]): EnvironmentApplication {
  return { ...APPLICATION, codebase, containers };
}

export const syntheticClean = derived({
  runtime: {
    state: "clean",
    url: DEV_RUNTIME.url,
    lastUpload: DEV_RUNTIME.lastUpload,
    secretsScanned: true,
  },
  applications: [
    applicationOf(APPLICATION.codebase, {
      ...RUNNING,
      vulnerabilities: NO_FINDING_COUNTS,
      secrets: NO_FINDING_COUNTS,
    }),
  ],
});

/** No active exposed secret, though the namespace has a scan of them. */
export const syntheticNoActiveSecret = derived({
  runtime: { ...DEV_RUNTIME, secrets: NO_FINDING_COUNTS },
});

/** test-go-app as recorded, an istio-proxy beside it that is worse in its secrets and milder in its vulnerabilities. */
export const syntheticSeveralContainers = derived({
  applications: [
    {
      ...APPLICATION,
      containers: [
        RUNNING,
        {
          ...RUNNING,
          container: "istio-proxy",
          workload: "deployment.istio-proxy",
          image: "docker.io/istio/proxyv2",
          vulnerabilities: severityCounts({ Medium: 9 }),
          secrets: severityCounts({ Critical: 2, High: 1 }),
        },
        STOPPED,
      ],
    },
  ],
});

export const syntheticNoVulnerabilityReport = derived({
  applications: [{ ...APPLICATION, containers: [{ ...RUNNING, vulnerabilities: null }] }],
});

export const syntheticApplicationNotRunning = derived({
  applications: [{ ...APPLICATION, state: "notRunning", lastUpload: null, containers: [STOPPED] }],
});

export const syntheticApplicationsNotListed = derived({
  containers: { ...DEV_SUMMARY.containers, withoutCodebase: null },
  applications: null,
});

export const syntheticSecretsTruncated = derived({
  runtime: {
    ...DEV_RUNTIME,
    secrets: { ...NO_FINDING_COUNTS, High: TRIAGED_RUNTIME_SCAN_LIMIT },
    secretsTruncated: true,
  },
});

/** The figures of the Core volume answer that its stories assert. */
export const CORE_VOLUME = {
  vulnerabilities: HIGH_VOLUME_COUNTS,
  secrets: HIGH_VOLUME_SECRETS,
  /** Containers of no Application. */
  withoutApplication: 109,
  /** The Application of three containers: the Critical count of its worst container and its secrets. */
  crowded: { codebase: "service-04", critical: 212, secrets: 3 },
} as const;

const CORE_APPLICATIONS = Array.from({ length: 19 }, (_, index) => {
  const codebase = `service-${String(index + 1).padStart(2, "0")}`;
  const container = (
    name: string,
    found: Partial<SeverityCounts>,
    secrets = index % 4 === 0 ? severityCounts({ [index % 8 === 0 ? "Critical" : "Low"]: 1 }) : NO_FINDING_COUNTS
  ): RunningEnvironmentContainer => ({
    ...RUNNING,
    workload: `deployment.${name}`,
    container: name,
    vulnerabilities: severityCounts(found),
    secrets,
  });

  if (codebase === CORE_VOLUME.crowded.codebase) {
    return applicationOf(
      codebase,
      container(
        `${codebase}-api`,
        { Critical: CORE_VOLUME.crowded.critical, High: 640, Medium: 1820 },
        severityCounts({ Critical: CORE_VOLUME.crowded.secrets })
      ),
      container(`${codebase}-sidecar`, { High: 3, Low: 12 }),
      container(`${codebase}-worker`, { Medium: 40 })
    );
  }
  return applicationOf(codebase, container(codebase, { Critical: index % 5 === 0 ? 7 : 0, High: (index * 11) % 90 }));
});

/** A busy Environment of a core cluster: three-digit counts, 19 Applications and most containers of none. */
export const syntheticCoreVolume = derived({
  runtime: { ...DEV_RUNTIME, vulnerabilities: CORE_VOLUME.vulnerabilities, secrets: CORE_VOLUME.secrets },
  containers: {
    scanned:
      CORE_VOLUME.withoutApplication +
      CORE_APPLICATIONS.flatMap(({ containers }) => containers).filter(isRunningEnvironmentContainer).length,
    withoutCodebase: CORE_VOLUME.withoutApplication,
    notRunning: 4,
  },
  applications: CORE_APPLICATIONS,
});

/** An Environment whose namespace and cluster are named after neither its Deployment nor itself. */
export const syntheticCustomNamespace = derived(
  {
    place: { cluster: "edge-cluster", namespace: "team-sandbox" },
    runtime: { ...DEV_RUNTIME, url: "https://defectdojo.example.test/asset/42" },
  },
  { ...DEV.input, cdPipeline: "nightly-builds", stage: "canary" }
);
