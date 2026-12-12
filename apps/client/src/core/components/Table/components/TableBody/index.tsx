import React from "react";

import { EmptyList } from "@/core/components/EmptyList";
import { ErrorContent } from "@/core/components/ErrorContent";
import { Alert } from "@/core/components/ui/alert";
import { Skeleton } from "@/core/components/ui/skeleton";
import { TableBodyUI, TableCellUI, TableRowUI } from "@/core/components/ui/table";
import { RequestError } from "@/core/types/global";

import { TableRow } from "./components/TableRow";
import { TableBodyProps } from "./types";

const SKELETON_WIDTHS = ["60%", "45%", "75%", "50%", "40%", "70%", "55%", "65%", "35%", "80%"];

const isSelectedRow = <DataType,>(isSelected: (row: DataType) => boolean, row: DataType) =>
  isSelected ? isSelected(row) : false;

export const TableBody = <DataType,>({
  blockerError,
  errors,
  isLoading,
  columns,
  data,
  handleRowClick,
  rowProps,
  selection,
  expandable,
  emptyListComponent,
  page,
  rowsPerPage,
  isEmptyFilterResult,
  blockerComponent,
}: TableBodyProps<DataType>) => {
  const visibleColumns = React.useMemo(() => columns.filter((column) => column.cell.show !== false), [columns]);

  // Calculate total column span including selection and expandable columns
  const totalColumnSpan = React.useMemo(() => {
    let span = visibleColumns.length;

    // Add 1 for expandable column if present
    if (expandable) {
      span += 1;
    }

    // Add 1 for selection column if it should be shown
    // Selection column is shown when:
    // - handleSelectRow exists
    // - data exists and has length
    // - not loading
    // - no blocker error/component
    if (
      selection?.handleSelectRow &&
      data !== null &&
      data.length > 0 &&
      !isLoading &&
      !blockerError &&
      !blockerComponent
    ) {
      span += 1;
    }

    return span;
  }, [visibleColumns.length, expandable, selection?.handleSelectRow, data, isLoading, blockerError, blockerComponent]);

  const renderTableBody = React.useCallback(() => {
    if (blockerError) {
      return (
        <TableRowUI>
          <TableCellUI colSpan={totalColumnSpan} className="border-b-0 px-0 pb-0 text-center">
            <ErrorContent error={blockerError as RequestError} />
          </TableCellUI>
        </TableRowUI>
      );
    }

    if (blockerComponent) {
      return (
        <TableRowUI>
          <TableCellUI colSpan={totalColumnSpan} className="border-b-0 px-0 pb-0 text-center">
            {blockerComponent}
          </TableCellUI>
        </TableRowUI>
      );
    }

    if (isLoading) {
      return Array.from({ length: rowsPerPage }, (_, rowIdx) => (
        <TableRowUI key={`skeleton-row-${rowIdx}`}>
          {expandable && <TableCellUI className="w-10 px-1 py-2" />}
          {visibleColumns.map((column, colIdx) => (
            <TableCellUI key={column.id} className="px-3 py-2">
              <Skeleton
                className="h-4"
                style={{ width: SKELETON_WIDTHS[(rowIdx + colIdx) % SKELETON_WIDTHS.length] }}
              />
            </TableCellUI>
          ))}
        </TableRowUI>
      ));
    }

    if (data !== null && data?.length && !isLoading) {
      return (
        <>
          {errors && !!errors.length && (
            <TableRowUI>
              <TableCellUI colSpan={totalColumnSpan} className="border-b-0 px-0 pb-0 text-center">
                <Alert variant="default">
                  {errors.map((error, index) => (
                    <div key={index}>{error?.message || error?.toString()}</div>
                  ))}
                </Alert>
              </TableCellUI>
            </TableRowUI>
          )}
          {data.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage).map((row, idx: number) => {
            const _isSelected = selection?.isRowSelected ? isSelectedRow(selection.isRowSelected, row) : false;
            const _isSelectable = selection?.isRowSelectable ? selection?.isRowSelectable(row) : true;
            const unselectableReason = !_isSelectable ? selection?.getRowUnselectableReason?.(row) : undefined;

            const rowId = expandable?.getRowId(row);
            const isExpanded = rowId !== undefined && expandable?.expandedRowIds?.has(rowId);
            const rowName = rowId === undefined ? undefined : expandable?.getRowName?.(row) || String(rowId);
            const expandedContent = expandable?.expandedRowRender(row);

            return (
              <TableRow
                key={`table-row-${idx}`}
                item={row}
                columns={columns}
                isRowSelected={_isSelected}
                isRowSelectable={_isSelectable}
                unselectableReason={unselectableReason}
                handleRowClick={handleRowClick}
                rowProps={rowProps?.(row)}
                handleSelectRowClick={selection?.handleSelectRow}
                isExpandable={!!expandable}
                isExpanded={isExpanded}
                rowName={rowName}
                onToggleExpand={() => {
                  if (!expandable || rowId === undefined) return;

                  const newExpandedIds = new Set<string | number>(expandable.expandedRowIds || new Set());
                  if (newExpandedIds.has(rowId)) {
                    newExpandedIds.delete(rowId);
                  } else {
                    newExpandedIds.add(rowId);
                  }
                  expandable.onExpandedRowsChange?.(newExpandedIds);
                }}
                expandedContent={expandedContent}
              />
            );
          })}
        </>
      );
    }

    if (isEmptyFilterResult) {
      return (
        <TableRowUI>
          <TableCellUI colSpan={totalColumnSpan} className="border-b-0 px-0 pb-0 text-center">
            <EmptyList customText={"No results found!"} isSearch />
          </TableCellUI>
        </TableRowUI>
      );
    }

    return (
      <>
        {errors && !!errors.length && (
          <TableRowUI>
            <TableCellUI colSpan={totalColumnSpan} className="border-b-0 px-0 pb-0 text-center">
              <Alert variant="default">
                {errors.map((error, index) => (
                  <div key={index}>{error?.message || error?.toString()}</div>
                ))}
              </Alert>
            </TableCellUI>
          </TableRowUI>
        )}
        {emptyListComponent && (
          <TableRowUI>
            <TableCellUI colSpan={totalColumnSpan} className="border-b-0 px-0 pb-0 text-center">
              <>{emptyListComponent}</>
            </TableCellUI>
          </TableRowUI>
        )}
      </>
    );
  }, [
    columns,
    visibleColumns,
    totalColumnSpan,
    blockerError,
    blockerComponent,
    isLoading,
    data,
    isEmptyFilterResult,
    emptyListComponent,
    errors,
    page,
    rowsPerPage,
    selection,
    handleRowClick,
    rowProps,
    expandable,
  ]);

  return <TableBodyUI>{renderTableBody()}</TableBodyUI>;
};
