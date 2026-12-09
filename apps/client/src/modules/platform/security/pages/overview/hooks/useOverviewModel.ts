import { useMemo } from "react";
import type { OverviewNamespace } from "@my-project/shared";
import { useStore } from "@tanstack/react-form";
import { useFilterContext } from "@/core/providers/Filter";
import type { OverviewFilterValues } from "@/modules/platform/security/components/defectdojo/FindingFilter/types";
import { requestPlace, requestSeverity } from "@/modules/platform/security/components/defectdojo/FindingFilter/utils";
import { useFindingsScope } from "@/modules/platform/security/components/defectdojo/useFindingsScope";
import { PART_NAME } from "../utils/copy";
import type { LinkContext } from "../utils/links";
import {
  levelsInView,
  namespaceEntry,
  namespacesInView,
  projectEntry,
  projectsInView,
  runtimeBlock,
  scanLevelBlock,
} from "../utils/model";
import { partStatus, type Part } from "../utils/parts";
import { useSecurityOverview } from "./useSecurityOverview";

export interface OverviewModelOptions {
  namespace: string;
  clusterName: string;
}

/**
 * Everything the blocks, the tabs and the bar read, from the two parts and the values of the bar: no request of its
 * own, except the places of the bar when the Runtime part gives none (not asked, failed, or without namespaces).
 */
export function useOverviewModel({ namespace, clusterName }: OverviewModelOptions) {
  const { form } = useFilterContext<unknown, OverviewFilterValues>();
  const values = useStore(form.store, (state) => state.values);
  const { runtime, codebases } = useSecurityOverview({ namespace, state: values.state });
  const levels = useMemo(() => levelsInView(values.level), [values.level]);

  const runtimeData = runtime?.data?.state === "data" ? runtime.data : null;
  const codebasesData = codebases.data?.state === "data" ? codebases.data : null;
  const needsOwnScope = levels.runtime && (runtime === null || (!runtime.isPending && runtimeData === null));
  const ownScope = useFindingsScope({ namespace }, { enabled: needsOwnScope });
  const ownScopeData = ownScope.data?.state === "data" ? ownScope.data : null;

  const severity = requestSeverity(values);
  const { clusters: pickedClusters, workloadNamespace: pickedNamespace } = requestPlace(values);

  const runtimeView = useMemo(() => {
    if (runtimeData === null) return null;
    const filters = { clusters: pickedClusters ?? runtimeData.defaultClusters, namespace: pickedNamespace };
    const options = { withCluster: runtimeData.clusters.length > 1, secretsTruncated: runtimeData.secretsTruncated };
    const entriesOf = (rows: OverviewNamespace[]) => rows.map((row) => namespaceEntry(row, options));
    const entries = entriesOf(namespacesInView(runtimeData.namespaces, filters));
    return {
      block: runtimeBlock(entries, runtimeData.secretsTruncated),
      tabEntries: severity ? entriesOf(namespacesInView(runtimeData.namespaces, { ...filters, severity })) : entries,
    };
  }, [runtimeData, pickedNamespace, pickedClusters, severity]);

  const projectEntries = useMemo(() => codebasesData?.codebases.map(projectEntry) ?? null, [codebasesData]);

  const projectsView = useMemo(() => {
    if (projectEntries === null) return null;
    const filters = { levels: levels.scanLevels, codebase: values.codebase || undefined };
    const inView = projectsInView(projectEntries, filters);
    return {
      blocks: levels.scanLevels.map((level) => scanLevelBlock(inView, level)),
      tabEntries: severity ? projectsInView(projectEntries, { ...filters, severity }) : inView,
    };
  }, [projectEntries, levels.scanLevels, values.codebase, severity]);

  const links: LinkContext = {
    clusterName,
    namespace,
    state: values.state === "active" ? undefined : values.state,
  };
  const parts: Record<"runtime" | "codebases" | "scope", Part> = {
    runtime: { what: PART_NAME.runtime, query: runtime },
    codebases: { what: PART_NAME.codebases, query: codebases },
    scope: { what: PART_NAME.page, query: needsOwnScope ? ownScope : null },
  };
  const status = {
    runtime: partStatus(parts.runtime),
    codebases: partStatus(parts.codebases),
    scope: partStatus(parts.scope),
  };

  return {
    values,
    levels,
    /** A state other than Active: no level blocks, the tabs show that state's counts. */
    triaged: values.state !== "active",
    links,
    parts,
    status,
    /** The places of the bar: the Runtime answer, the bar's own read, or none yet. */
    scope: runtimeData ?? (needsOwnScope ? ownScopeData : null),
    /** The place picked in the bar, which the lists open on. */
    place: { cluster: pickedClusters, namespace: pickedNamespace },
    runtimeView,
    projectsView,
  };
}

export type OverviewModel = ReturnType<typeof useOverviewModel>;
