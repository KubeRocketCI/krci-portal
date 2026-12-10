import React from "react";
import type { CodebaseScanLevel } from "@my-project/shared";
import type { TableColumn } from "@/core/components/Table/types";
import { NO_VALUE } from "@/modules/platform/security/components/defectdojo/constants";
import type { ShownColumns } from "../../../levels";
import { tagColumn, uploadedColumn } from "../../LevelDataTable/columns";
import { ScanFigures, ScanFindingsCell, ScanName } from "../cells";
import type { ScanTableRow } from "../rows";

export interface ScanColumnsOptions {
  level: CodebaseScanLevel;
  shown: ShownColumns;
  max: number;
}

/** The columns of a Code or Image table, each with the floor its content needs; Image tag at Image only. */
export function useColumns({ level, shown, max }: ScanColumnsOptions): TableColumn<ScanTableRow>[] {
  return React.useMemo((): TableColumn<ScanTableRow>[] => {
    const scanOf = (row: ScanTableRow) => (row.kind === "scan" ? row.scan : undefined);
    return [
      {
        id: "scan",
        label: "Scan",
        data: { render: ({ data }) => <ScanName row={data} /> },
        cell: { baseWidth: 28, minWidth: 160 },
      },
      {
        id: "branch",
        label: "Branch",
        data: { render: ({ data }) => (data.kind === "scan" ? data.scan.ref.branch : (data.branch ?? NO_VALUE)) },
        cell: { baseWidth: 14, minWidth: 72 },
      },
      ...(level === "image" && shown.tag
        ? [tagColumn<ScanTableRow>((row) => scanOf(row)?.version, { baseWidth: 18, minWidth: 120 })]
        : []),
      {
        id: "findings",
        label: "Findings",
        data: { render: ({ data }) => <ScanFindingsCell row={data} level={level} max={max} /> },
        cell: { baseWidth: 18, minWidth: 96 },
      },
      {
        id: "attention",
        label: "Critical · High",
        data: { render: ({ data }) => <ScanFigures row={data} /> },
        cell: { baseWidth: 14, minWidth: 112 },
      },
      ...(shown.uploaded
        ? [uploadedColumn<ScanTableRow>((row) => scanOf(row)?.date, { baseWidth: 16, minWidth: 104 })]
        : []),
    ];
  }, [level, shown.tag, shown.uploaded, max]);
}
