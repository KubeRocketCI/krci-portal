import type { EnvironmentSummary, EnvironmentSummaryData } from "@my-project/shared";
import { plural } from "@/core/utils/format/plural";
import {
  statusWithoutData,
  type FindingsAnswer,
} from "@/modules/platform/security/components/defectdojo/SecurityStatus/statusWithoutData";
import { NOT_RUNNING_SENTENCE } from "@/modules/platform/security/components/defectdojo/copy";
import { stateSentence } from "@/modules/platform/security/components/defectdojo/SecurityStatus/statusCopy";
import type { SecurityStatusValue } from "@/modules/platform/security/components/defectdojo/SecurityStatus/types";

export interface EnvironmentView {
  /** The answer when the namespace product is known, its runtime state clean or not running included. */
  summary: EnvironmentSummaryData | null;
  /** The chip of the title row. `null` in the data state: the figures below it speak. */
  status: SecurityStatusValue | null;
  /**
   * What the title row says in words. Beside the chip of a state that has none of its own, which then draws no tooltip;
   * in the data state, alone.
   */
  sentence: string | null;
}

/** "4 of 5 containers belong to no Application."; `null` where none does, or the Applications cannot be read. */
export function containersWithoutApplication({
  scanned,
  withoutCodebase,
}: EnvironmentSummaryData["containers"]): string | null {
  if (withoutCodebase === null || withoutCodebase === 0) return null;
  return `${withoutCodebase} of ${plural(scanned, "container")} ${withoutCodebase === 1 ? "belongs" : "belong"} to no Application.`;
}

/** What the card tells for an answer, or for the request that failed when there is none. */
export function describeEnvironment({ data, error }: FindingsAnswer<EnvironmentSummary>): EnvironmentView {
  if (data?.state !== "data") {
    const status = statusWithoutData(data, error);
    return { summary: null, status, sentence: stateSentence(status) };
  }

  const { runtime } = data;
  if (runtime.state === "notRunning") {
    return { summary: data, status: { state: "notRunning" }, sentence: NOT_RUNNING_SENTENCE };
  }
  if (runtime.state === "clean") {
    return { summary: data, status: { state: "clean", lastUpload: runtime.lastUpload }, sentence: null };
  }
  return { summary: data, status: null, sentence: containersWithoutApplication(data.containers) };
}
