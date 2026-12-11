import {
  findingsVerdict,
  isRunningEnvironmentContainer,
  type EnvironmentContainer,
  type EnvironmentSummary,
  type FindingCandidate,
  type RunningEnvironmentContainer,
  type SeverityCounts,
} from "@my-project/shared";
import {
  statusWithoutData,
  type FindingsAnswer,
} from "@/modules/platform/security/components/defectdojo/SecurityStatus/statusWithoutData";
import { toSecurityStatus } from "@/modules/platform/security/components/defectdojo/SecurityStatus/toSecurityStatus";
import type { SecurityStatusValue } from "@/modules/platform/security/components/defectdojo/SecurityStatus/types";

/** The message of a Stage whose Argo CD Applications the user may not list: no container can be tied to an Application. */
export const APPLICATIONS_UNREADABLE = "Applications cannot be read.";

/** One candidate per container: a container that no longer runs is closed, and counts nothing. */
function candidatesOf(
  containers: readonly EnvironmentContainer[],
  reportOf: (container: RunningEnvironmentContainer) => Readonly<SeverityCounts> | null
): FindingCandidate[] {
  return containers.map((container) => {
    const name = `${container.workload}/${container.container}`;
    return isRunningEnvironmentContainer(container)
      ? { name, counts: reportOf(container), lastUpload: container.date }
      : { name, counts: null, running: false };
  });
}

/**
 * The status of the Application `codebase` in the answer of its Environment, or of the request that failed. The
 * counts of each kind come from the running container whose counts of that kind are the most severe, as
 * `findingsVerdict` picks them: nothing is added across containers.
 */
export function describeApplication(
  { data, error }: FindingsAnswer<EnvironmentSummary>,
  codebase: string
): SecurityStatusValue {
  if (data?.state !== "data") {
    return statusWithoutData(data, error);
  }
  if (data.applications === null) {
    return { state: "loadFailed", message: APPLICATIONS_UNREADABLE };
  }

  const application = data.applications.find((entry) => entry.codebase === codebase);
  if (!application) {
    return { state: "noScanData" };
  }

  return toSecurityStatus(
    findingsVerdict({
      vulnerabilities: candidatesOf(application.containers, (container) => container.vulnerabilities),
      secrets: candidatesOf(application.containers, (container) => container.secrets),
    })
  );
}
