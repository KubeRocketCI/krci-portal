import type { QueryClient } from "@tanstack/react-query";
import {
  securityOverviewCodebasesSchema,
  securityOverviewSchema,
  type DefectDojoFindingState,
  type FindingsScope,
  type SecurityOverview,
  type SecurityOverviewCodebases,
} from "@my-project/shared";
import { seedFilterData } from "@/modules/platform/security/components/defectdojo/__fixtures__/seedFilters";
import { securityOverviewCodebasesKey, securityOverviewKey } from "../hooks/useSecurityOverview";
import testbed from "./testbed.json";

export const OVERVIEW_NAMESPACE = testbed.runtime.active.input.namespace;

export interface OverviewAnswers {
  state?: DefectDojoFindingState;
  /** Left out, and under a state other than Active: the page asks for no Runtime part. */
  runtime?: SecurityOverview;
  codebases: SecurityOverviewCodebases;
}

/** The states the Codebases part is recorded for; the Runtime part is recorded for Active. */
export type RecordedState = keyof typeof testbed.codebases;

/**
 * Answers of `getSecurityOverview` and `getSecurityOverviewCodebases` recorded on the testbed by
 * packages/trpc/scripts/record-overview-fixtures.ts, checked against the schemas of the procedures.
 */
export function recordedRuntime(): SecurityOverview {
  return securityOverviewSchema.parse(testbed.runtime.active.output);
}

export function recordedCodebases(state: RecordedState): SecurityOverviewCodebases {
  return securityOverviewCodebasesSchema.parse(testbed.codebases[state].output);
}

/** Both parts as recorded for `state`; the page asks for the Runtime part under Active only. */
export function recordedAnswers(state: RecordedState): OverviewAnswers {
  const codebases = recordedCodebases(state);

  return state === "active" ? { state, runtime: recordedRuntime(), codebases } : { state, codebases };
}

/** The Runtime part as recorded for Active, which holds data. */
export function recordedRuntimeData(): Extract<SecurityOverview, { state: "data" }> {
  const runtime = recordedRuntime();
  if (runtime.state !== "data") throw new Error("The Runtime recording holds no data");
  return runtime;
}

/** The places of the recording, as the bar's own read of the scope answers them. */
export function recordedScope(): FindingsScope {
  const { defaultClusters, stageClusters, clusters, namespaces } = recordedRuntimeData();
  return {
    state: "data",
    defaultClusters,
    stageClusters,
    clusters,
    namespaces: namespaces.map(({ cluster, namespace, environment }) => ({ cluster, namespace, environment })),
  };
}

/** Both parts as recorded for DefectDojo not configured, and for DefectDojo that refuses the connection. */
export function recordedOutage(outage: "notConfigured" | "unreachable"): OverviewAnswers {
  return {
    runtime: securityOverviewSchema.parse(testbed[outage].runtime.output),
    codebases: securityOverviewCodebasesSchema.parse(testbed[outage].codebases.output),
  };
}

/**
 * Seeds the answers of both procedures under the keys the page reads for `state`, and the places and Codebases of the
 * bar, so that no story reads them.
 */
export function seedOverview({ state = "active", runtime, codebases }: OverviewAnswers) {
  return (queryClient: QueryClient) => {
    if (runtime && state === "active") {
      queryClient.setQueryData(securityOverviewKey({ namespace: OVERVIEW_NAMESPACE, state }), runtime);
    }
    queryClient.setQueryData(securityOverviewCodebasesKey({ namespace: OVERVIEW_NAMESPACE, state }), codebases);
    seedFilterData(queryClient, {
      namespace: OVERVIEW_NAMESPACE,
      scope: recordedScope(),
      // The bar lists the Codebases the caller can read.
      codebases:
        codebases.state === "data"
          ? codebases.codebases.filter(({ known }) => known).map(({ codebase }) => codebase)
          : [],
    });
  };
}
