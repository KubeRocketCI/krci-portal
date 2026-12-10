import type { DefectDojoLevel, RuntimeContainer, RuntimeEnvironment, ScanRef } from "@my-project/shared";
import type { ChipLinkTarget } from "@/modules/platform/security/components/shared/chipLink";
import type { FindingsTableLevelProps } from "@/modules/platform/security/components/defectdojo/FindingsTable";
import type { VulnerabilityLevel } from "@/modules/platform/security/components/defectdojo/ListLinks";
import { environmentLabel, isSameEnvironment } from "@/modules/platform/security/components/defectdojo/utils";
import type { RunningContainer, SecurityFindingsFocus } from "./types";

export function containerLabel(
  environment: Pick<RuntimeEnvironment, "cdPipeline" | "stage">,
  { container }: Pick<RuntimeContainer, "container">
): string {
  return `${container} in ${environmentLabel(environment)}`;
}

export function containerTestUrl({
  vulnerabilities,
  secrets,
}: Pick<RunningContainer, "vulnerabilities" | "secrets">): string | undefined {
  return (vulnerabilities ?? secrets)?.testUrl;
}

export function isFocusedEnvironment(
  environment: Pick<RuntimeEnvironment, "cdPipeline" | "stage">,
  focus: SecurityFindingsFocus | null
): boolean {
  return !!focus && isSameEnvironment(environment, focus);
}

export function vulnerabilityLinkLevel(ref: ScanRef): VulnerabilityLevel | undefined {
  if (ref.level === "runtime") {
    return ref.reportKind === "vulnerabilityreport" ? "runtime" : undefined;
  }
  return ref.level === "image" ? "image" : undefined;
}

/** The findings table of a scan: a place in the source, or a component and a fix with the list its ids open. */
export function findingsTableLevel(ref: ScanRef): FindingsTableLevelProps {
  const secrets = ref.level === "code" || (ref.level === "runtime" && ref.reportKind === "exposedsecretreport");
  return secrets ? { level: "code" } : { level: "image", vulnerabilityLevel: vulnerabilityLinkLevel(ref) };
}

/** The link of a figure of a row: the DefectDojo page of `target`, in a new tab. */
export function defectDojoTarget(href: string, target: string): ChipLinkTarget {
  return { href, linkLabel: `${target}, opens DefectDojo in a new tab` };
}

/** The id of the card of a level's table: the verdict of the level's card links to it. */
export const levelTableId = (level: DefectDojoLevel) => `security-findings-${level}`;
