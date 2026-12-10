import { useMemo } from "react";
import { needsAttention, totalOf, type PipelineEnvironments, type PipelineEnvironmentsInput } from "@my-project/shared";
import type { SecurityStatusValue } from "@/modules/platform/security/components/defectdojo/SecurityStatus/types";
import { usePipelineEnvironments } from "../../../hooks/usePipelineEnvironments";
import { runtimeValue, type EnvironmentStatus } from "../../EnvironmentSecurity/model";
import type { AttentionCounts } from "../edgeCues";

/** A state of the whole answer: printed once above the row, and the cards carry no block. */
export type OutageStatus = Extract<SecurityStatusValue, { state: "notConfigured" | "unreachable" | "loadFailed" }>;

const LOADING = { state: "loading" } as const;

export interface EnvironmentsSecurity {
  /** `null` while the answer has figures or is pending. */
  outage: OutageStatus | null;
  statusOf: (stage: string) => EnvironmentStatus | typeof LOADING;
  /** The largest vulnerability total of the answer, which holds every Environment: the page's filter never moves it. */
  scaleMax: number;
  attention: ReadonlyMap<string, AttentionCounts>;
}

type DataEnvironments = Extract<PipelineEnvironments, { state: "data" }>["environments"];

/** No figures: every block is a skeleton while the answer is pending, and no block is drawn during an outage. */
const NO_FIGURES = { statusOf: () => LOADING, scaleMax: 0, attention: new Map<string, AttentionCounts>() };

/** What the edge cue reads: Critical and High of each Environment that holds either; no other ever raises a cue. */
export function attentionByStage(environments: DataEnvironments): ReadonlyMap<string, AttentionCounts> {
  return new Map(
    environments.flatMap(({ stage, runtime }) =>
      runtime.state === "data" && needsAttention(runtime.vulnerabilities)
        ? [[stage, { Critical: runtime.vulnerabilities.Critical, High: runtime.vulnerabilities.High }] as const]
        : []
    )
  );
}

/** What the row of Environment cards draws from the answer, or from the error of the request that failed. */
export function environmentsSecurity(
  answer: PipelineEnvironments | undefined,
  error: { message: string } | null
): EnvironmentsSecurity {
  if (answer === undefined) {
    return { ...NO_FIGURES, outage: error === null ? null : { state: "loadFailed", message: error.message } };
  }
  if (answer.state !== "data") {
    return { ...NO_FIGURES, outage: { state: answer.state } };
  }

  const runtimes = new Map(answer.environments.map(({ stage, runtime }) => [stage, runtime]));
  const totals = answer.environments.map(({ runtime }) =>
    runtime.state === "data" ? totalOf(runtime.vulnerabilities) : 0
  );
  return {
    outage: null,
    // A Stage created after the answer has no runtime test yet; the next fetch reads it.
    statusOf: (stage) => runtimeValue(runtimes.get(stage)),
    scaleMax: Math.max(0, ...totals),
    attention: attentionByStage(answer.environments),
  };
}

/** The one answer of the Environments tab, read once for every card; Retry asks it again. */
export function useEnvironmentsSecurity(input: PipelineEnvironmentsInput) {
  const query = usePipelineEnvironments(input);
  const security = useMemo(() => environmentsSecurity(query.data, query.error), [query.data, query.error]);

  return { security, onRetry: () => void query.refetch(), isRetrying: query.isFetching };
}
