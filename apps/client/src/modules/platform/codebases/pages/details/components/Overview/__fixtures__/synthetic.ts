// SYNTHETIC data: derived from the recording of the testbed (test-go-app), not recorded from it. Only for a state the
// testbed does not hold.
import {
  NO_FINDING_COUNTS,
  codebaseSecurityLineSchema,
  type SecurityLineContainer,
  type SecurityLineLevels,
  type SeverityCounts,
} from "@my-project/shared";
import {
  HIGH_VOLUME_COUNTS,
  HIGH_VOLUME_SECRETS,
} from "@/modules/platform/security/components/shared/__fixtures__/severityCounts";
import { levelsOf, recorded, type Answer } from "./seed";

const TEST_GO_APP = recorded("test-go-app");

function syntheticLevels(change: (levels: SecurityLineLevels) => SecurityLineLevels): Answer {
  return {
    input: TEST_GO_APP.input,
    line: codebaseSecurityLineSchema.parse({ state: "data", levels: change(levelsOf(TEST_GO_APP)) }),
  };
}

/** The Environment demo / dev of the recording: its running container has vulnerabilities and an exposed secret. */
const DEMO_DEV = levelsOf(TEST_GO_APP).runtime.environments.find(
  ({ cdPipeline, stage }) => cdPipeline === "demo" && stage === "dev"
);
if (!DEMO_DEV) {
  throw new Error("The recording of test-go-app has no Environment demo / dev");
}

const withCounts = <Report extends { counts: SeverityCounts }>(report: Report | null, counts: SeverityCounts) =>
  report && { ...report, counts };

/** A report the container lacks stays lacking. */
function countedContainer(
  container: SecurityLineContainer,
  vulnerabilities: SeverityCounts,
  secrets: SeverityCounts
): SecurityLineContainer {
  return container.state === "running"
    ? {
        ...container,
        vulnerabilities: withCounts(container.vulnerabilities, vulnerabilities),
        secrets: withCounts(container.secrets, secrets),
      }
    : container;
}

const withoutFindings = <Scan extends { counts: SeverityCounts }>(scans: readonly Scan[]) =>
  scans.map((scan) => ({ ...scan, counts: NO_FINDING_COUNTS }));

/** Every scan of the default branch and every running container without an active finding. */
export const syntheticClean = syntheticLevels(({ code, image, runtime }) => ({
  code: { scans: withoutFindings(code.scans) },
  image: { scans: withoutFindings(image.scans) },
  runtime: {
    environments: runtime.environments.map((environment) => ({
      ...environment,
      containers: environment.containers.map((container) =>
        countedContainer(container, NO_FINDING_COUNTS, NO_FINDING_COUNTS)
      ),
    })),
  },
}));

/** Every container of every Environment closed: the level says "Not running". */
export const syntheticNotRunning = syntheticLevels((levels) => ({
  ...levels,
  runtime: {
    environments: levels.runtime.environments.map((environment) => ({
      ...environment,
      containers: environment.containers.map(({ workload, container }) => ({
        state: "notRunning" as const,
        workload,
        container,
      })),
    })),
  },
}));

/** Only demo / dev of the recording: the project runs in one Environment. */
export const syntheticOneEnvironment = syntheticLevels((levels) => ({
  ...levels,
  runtime: { environments: [DEMO_DEV] },
}));

/** The Environments of the large installation, in their order. */
export const CORE_STAGES = ["dev", "qa", "uat", "perf", "stage", "prod", "hotfix", "dr"];

/** The Environment of the large installation whose container has thousands of findings. */
export const CORE_MOST_SEVERE_STAGE = "uat";

/**
 * The volume of a large installation: the own image's scans of the recording under several image names, and one
 * Environment per `CORE_STAGES` entry, each running the container of demo / dev.
 */
export const syntheticCoreVolume = syntheticLevels(({ code, image }) => {
  const ownScans = image.scans.filter((scan) => scan.ref.image?.endsWith(`/${TEST_GO_APP.input.name}`));
  if (ownScans.length === 0) {
    throw new Error("The recording of test-go-app has no scan of its own image");
  }
  return {
    code,
    image: {
      scans: ["", "-worker", "-migrations"].flatMap((suffix) =>
        ownScans.map((scan) => ({ ...scan, ref: { ...scan.ref, image: `${scan.ref.image}${suffix}` } }))
      ),
    },
    runtime: {
      environments: CORE_STAGES.map((stage) => ({
        cdPipeline: "demo",
        stage,
        containers:
          stage === CORE_MOST_SEVERE_STAGE
            ? DEMO_DEV.containers.map((container) =>
                countedContainer(container, HIGH_VOLUME_COUNTS, HIGH_VOLUME_SECRETS)
              )
            : DEMO_DEV.containers,
      })),
    },
  };
});

const tenfold = ({ Critical, High, Medium, Low, Info }: SeverityCounts): SeverityCounts => ({
  Critical: Critical * 10,
  High: High * 10,
  Medium: Medium * 10,
  Low: Low * 10,
  Info: Info * 10,
});

const tenfoldReport = <Report extends { counts: SeverityCounts }>(report: Report | null) =>
  report && { ...report, counts: tenfold(report.counts) };

/** `syntheticCoreVolume` with every Runtime count ten times higher: each Runtime chip one digit longer. */
export const syntheticCoreVolumeTenfold = syntheticLevels(() => {
  const levels = levelsOf(syntheticCoreVolume);
  return {
    ...levels,
    runtime: {
      environments: levels.runtime.environments.map((environment) => ({
        ...environment,
        containers: environment.containers.map((container) =>
          container.state === "running"
            ? {
                ...container,
                vulnerabilities: tenfoldReport(container.vulnerabilities),
                secrets: tenfoldReport(container.secrets),
              }
            : container
        ),
      })),
    },
  };
});
