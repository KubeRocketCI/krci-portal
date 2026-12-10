import React from "react";
import type { TableColumn } from "@/core/components/Table/types";
import { NO_VALUE } from "@/modules/platform/security/components/defectdojo/constants";
import { EnvironmentLink } from "@/modules/platform/security/components/defectdojo/FoundIn";
import { OwnImageBadge } from "@/modules/platform/security/components/defectdojo/OwnImageBadge";
import type { ShownColumns } from "../../../levels";
import { TargetName } from "../../LevelCells";
import { tagColumn, uploadedColumn } from "../../LevelDataTable/columns";
import { ContainerFigures, ContainerFindings } from "../cells";
import { runningContainer, type RuntimeTableRow } from "../rows";

export interface RuntimeColumnsOptions {
  shown: ShownColumns;
  max: number;
  /** The portal cluster and the namespace of the Codebase: where the Environment page opens. */
  clusterName: string;
  namespace: string;
}

/** The columns of the Runtime table, each with the floor its content needs. */
export function useColumns({
  shown,
  max,
  clusterName,
  namespace,
}: RuntimeColumnsOptions): TableColumn<RuntimeTableRow>[] {
  return React.useMemo(
    (): TableColumn<RuntimeTableRow>[] => [
      {
        id: "container",
        label: "Container",
        data: {
          render: ({ data }) =>
            data.kind === "container" ? (
              <TargetName
                name={data.container.container}
                mark={<OwnImageBadge ownImage={data.container.ownImage} />}
                detail={data.container.workload}
              />
            ) : (
              NO_VALUE
            ),
        },
        cell: { baseWidth: 24, minWidth: 150 },
      },
      {
        id: "environment",
        label: "Environment",
        data: {
          render: ({ data }) => (
            <div className="flex min-w-0 flex-col gap-0.5">
              <EnvironmentLink clusterName={clusterName} namespace={namespace} environment={data.environment} />
              <span className="text-muted-foreground text-xs break-words">
                {data.environment.clusterName} / {data.environment.namespace}
              </span>
            </div>
          ),
        },
        cell: { baseWidth: 22, minWidth: 130 },
      },
      ...(shown.tag
        ? [tagColumn<RuntimeTableRow>((row) => runningContainer(row)?.version, { baseWidth: 18, minWidth: 100 })]
        : []),
      {
        id: "findings",
        label: "Findings",
        data: { render: ({ data }) => <ContainerFindings row={data} max={max} /> },
        cell: { baseWidth: 18, minWidth: 100 },
      },
      {
        id: "attention",
        label: "Critical · High",
        data: { render: ({ data }) => <ContainerFigures row={data} /> },
        cell: { baseWidth: 18, minWidth: 120 },
      },
      ...(shown.uploaded
        ? [uploadedColumn<RuntimeTableRow>((row) => runningContainer(row)?.date, { baseWidth: 16, minWidth: 96 })]
        : []),
    ],
    [shown.tag, shown.uploaded, max, clusterName, namespace]
  );
}
