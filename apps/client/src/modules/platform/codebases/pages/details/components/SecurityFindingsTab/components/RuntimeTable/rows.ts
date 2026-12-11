import { runtimeContainerKey, type RuntimeContainer, type RuntimeEnvironment } from "@my-project/shared";
import { levelCaption } from "@/modules/platform/security/components/defectdojo/copy";
import { environmentLabel } from "@/modules/platform/security/components/defectdojo/utils";
import type { ChipLinkTarget } from "@/modules/platform/security/components/shared/chipLink";
import type { RunningContainer } from "../../types";
import { containerLabel, defectDojoTarget } from "../../utils";

export type RuntimeTableRow =
  | { kind: "container"; id: string; environment: RuntimeEnvironment; container: RuntimeContainer }
  /** An Environment with no runtime test: the security operator has not reported it. */
  | { kind: "noScanData"; id: string; environment: RuntimeEnvironment };

/** One row per container of every Environment, in the order of the answer; an Environment without one is one row. */
export function runtimeTableRows(environments: readonly RuntimeEnvironment[]): RuntimeTableRow[] {
  return environments.flatMap((environment): RuntimeTableRow[] => {
    if (environment.containers.length === 0) {
      return [{ kind: "noScanData", id: JSON.stringify([environment.cdPipeline, environment.stage]), environment }];
    }
    return environment.containers.map((container) => ({
      kind: "container",
      id: runtimeContainerKey(environment, container),
      environment,
      container,
    }));
  });
}

export function runtimeTableRowName(row: RuntimeTableRow): string {
  return row.kind === "container" ? containerLabel(row.environment, row.container) : environmentLabel(row.environment);
}

export function runningContainer(row: RuntimeTableRow): RunningContainer | null {
  return row.kind === "container" && row.container.state === "running" ? row.container : null;
}

/** The name of a running container's row, its caption, and the link of its figures: its vulnerability report. */
export function containerFacts(
  environment: RuntimeEnvironment,
  container: RunningContainer
): { label: string; caption: string; link: ChipLinkTarget | undefined } {
  const label = containerLabel(environment, container);
  const { vulnerabilities } = container;
  return {
    label,
    caption: levelCaption("runtime", label),
    link: vulnerabilities ? defectDojoTarget(vulnerabilities.testUrl, label) : undefined,
  };
}
