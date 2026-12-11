import {
  findingsVerdict,
  hasActiveRuntimeFindings,
  moreSeverePart,
  type FindingCandidate,
  type FindingsVerdict,
  type SecurityLineEnvironment,
  type StageRef,
  type VerdictKind,
} from "@my-project/shared";
import { environmentLabel, isSameEnvironment } from "../utils";
import { toSecurityStatus } from "./toSecurityStatus";
import type { SecurityStatusValue, TipLine } from "./types";

export interface RuntimeCaptionInput {
  /** The number of Environments where the project runs: those with a running container. */
  runningEnvironments: number;
  /** "demo / dev": the Environment of the more severe part of the verdict; `null` unless the verdict has a finding. */
  environment: string | null;
  /** The running containers with an active finding in that Environment. */
  containersWithFindings: number;
}

/**
 * What the Runtime verdict of a project covers, without the level word: "every Environment" unless it has findings;
 * then "containers in demo / dev" (or "most severe of 2 containers in demo / dev") where the project runs in one
 * Environment, and "most severe of N Environments", naming none, where it runs in several.
 */
export function runtimeCaption({
  runningEnvironments,
  environment,
  containersWithFindings,
}: RuntimeCaptionInput): string {
  if (environment === null) return "every Environment";
  if (runningEnvironments > 1) return `most severe of ${runningEnvironments} Environments`;
  return containersWithFindings > 1
    ? `most severe of ${containersWithFindings} containers in ${environment}`
    : `containers in ${environment}`;
}

function candidatesOf(
  environments: readonly SecurityLineEnvironment[],
  kind: VerdictKind
): FindingCandidate<StageRef>[] {
  return environments.flatMap(({ cdPipeline, stage, containers }, order) =>
    containers.map((container) => {
      const base = { name: `${container.workload}/${container.container}`, order, ref: { cdPipeline, stage } };
      if (container.state !== "running") return { ...base, counts: null, running: false };
      const report = kind === "vulnerabilities" ? container.vulnerabilities : container.secrets;
      return { ...base, counts: report?.counts ?? null, lastUpload: container.date };
    })
  );
}

/**
 * The Runtime verdict of a project: each report kind from its most severe running container of every Environment,
 * the Environment as the part's `ref`; of equal counts the earlier Environment.
 */
function projectRuntimeVerdict(environments: readonly SecurityLineEnvironment[]): FindingsVerdict<StageRef> {
  return findingsVerdict({
    vulnerabilities: candidatesOf(environments, "vulnerabilities"),
    secrets: candidatesOf(environments, "secrets"),
  });
}

export interface ProjectRuntimeStatus {
  value: SecurityStatusValue;
  /** What the verdict covers, without the level word: `runtimeCaption`. */
  covers: string;
  /** The Environment of the less severe part, where it is not that of the more severe one. */
  whereByKind?: Partial<Record<VerdictKind, string>>;
  /** Where the project runs in several Environments: where the figures come from, and every Environment. */
  extraLines?: readonly [TipLine];
  /** The Environment of the more severe part, where the verdict has data: a link to the findings opens it. */
  environment?: StageRef;
}

/**
 * The Runtime status of a project for its status element: the verdict, its caption, and the tooltip lines that place
 * it. With two or more Environments where it runs, the tooltip ends with "In demo / dev, the most severe of demo / dev,
 * demo / prod", and the line of the other part ends with its own Environment where that is another one.
 */
export function projectRuntimeStatus(environments: readonly SecurityLineEnvironment[]): ProjectRuntimeStatus {
  const verdict = projectRuntimeVerdict(environments);
  const runningIn = environments.filter(({ containers }) => containers.some(({ state }) => state === "running"));
  const lead = verdict.state === "data" ? moreSeverePart(verdict) : null;
  const leadPlace = lead?.part.ref ?? null;
  const leadEnvironment = leadPlace && environments.find((environment) => isSameEnvironment(environment, leadPlace));
  const caption = runtimeCaption({
    runningEnvironments: runningIn.length,
    environment: leadPlace && environmentLabel(leadPlace),
    containersWithFindings:
      leadEnvironment?.containers.filter(
        (container) => container.state === "running" && hasActiveRuntimeFindings(container)
      ).length ?? 0,
  });

  const whereByKind: Partial<Record<VerdictKind, string>> = {};
  for (const kind of ["vulnerabilities", "secrets"] as const) {
    const part = verdict[kind];
    const place = part?.worst ? part.ref : null;
    if (place && leadPlace && !isSameEnvironment(leadPlace, place)) whereByKind[kind] = `in ${environmentLabel(place)}`;
  }
  const across =
    leadPlace && runningIn.length > 1
      ? `In ${environmentLabel(leadPlace)}, the most severe of ${runningIn.map(environmentLabel).join(", ")}`
      : null;

  return {
    value: toSecurityStatus(verdict),
    covers: caption,
    ...(Object.keys(whereByKind).length > 0 ? { whereByKind } : {}),
    ...(across ? { extraLines: [{ kind: "plain", text: across }] as const } : {}),
    ...(leadPlace ? { environment: leadPlace } : {}),
  };
}
