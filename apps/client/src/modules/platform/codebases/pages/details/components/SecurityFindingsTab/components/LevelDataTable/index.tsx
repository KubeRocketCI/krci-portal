import React from "react";
import { DataTable } from "@/core/components/Table";
import { getTableFloor } from "@/core/components/Table/columnWidths";
import type { TableColumn, TableRowAttributes } from "@/core/components/Table/types";
import { ScrollportFit } from "../ScrollportFit";

export interface LevelDataTableProps<Row extends { id: string }> {
  tableId: string;
  rows: Row[];
  columns: TableColumn<Row>[];
  /** Measures the section: the first item of `useShownColumns`. */
  sectionRef: React.Ref<HTMLDivElement>;
  /** The id of the section, for a control that adds rows to it. */
  sectionId?: string;
  renderExpanded: (row: Row) => React.ReactNode;
  getRowName: (row: Row) => string;
  rowProps?: (row: Row) => TableRowAttributes;
}

/** The table of a level: rows that expand, no pager and no settings, never narrower than the floors of its columns. */
export function LevelDataTable<Row extends { id: string }>({
  tableId,
  rows,
  columns,
  sectionRef,
  sectionId,
  renderExpanded,
  getRowName,
  rowProps,
}: LevelDataTableProps<Row>) {
  const [expandedRowIds, setExpandedRowIds] = React.useState<Set<string | number>>(new Set());

  return (
    <div ref={sectionRef} id={sectionId} className="min-w-0">
      <DataTable<Row>
        id={tableId}
        data={rows}
        columns={columns}
        minWidth={getTableFloor(columns, { expand: true })}
        outlined={false}
        settings={{ show: false }}
        pagination={{ show: false }}
        rowProps={rowProps}
        expandable={{
          getRowId: (row) => row.id,
          getRowName,
          expandedRowIds,
          onExpandedRowsChange: setExpandedRowIds,
          expandedRowRender: (row) => <ScrollportFit>{renderExpanded(row)}</ScrollportFit>,
        }}
      />
    </div>
  );
}
