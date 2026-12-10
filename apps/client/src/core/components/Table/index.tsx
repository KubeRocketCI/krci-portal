import React from "react";
import { TableUI } from "@/core/components/ui/table";
import { TableBody } from "./components/TableBody";
import { TableHead } from "./components/TableHead";
import { TablePagination } from "./components/TablePagination";
import { TableSettings } from "./components/TableSettings";
import { TableColgroup } from "./components/TableColgroup";
import { ColumnResizer } from "./components/ColumnResizer";
import { PAGINATION_DEFAULTS, SELECTION_DEFAULTS, TABLE_SETTINGS_DEFAULTS, TABLE_WIDTH_DEFAULTS } from "./constants";
import { useFilteredData } from "./hooks/useFilteredData";
import { useColumnSync } from "./hooks/useColumnSync";
import { useColumnResize } from "./hooks/useColumnResize";
import { useTableSort } from "./hooks/useTableSort";
import { DataTableClientProps, TableProps, TableSelection, TableSettings as TableSettingsType } from "./types";
import { usePagination } from "@/core/hooks/usePagination";
import { isKnownTotal } from "@/core/components/ui/table-pagination/utils";
import { useIsNarrow } from "@/core/hooks/use-narrow";
import { cn } from "@/core/utils/classname";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/core/components/ui/sheet";
import { Button } from "@/core/components/ui/button";
import { SlidersHorizontal } from "lucide-react";

/** Router-backed page state. Client mode only. */
type ClientPager = ReturnType<typeof usePagination>;

type TableShellProps<DataType> = TableProps<DataType> & { clientPager: ClientPager | null };

/**
 * `usePagination` reads the router, so only the client-mode tree mounts it. Server mode
 * takes `page` and `rowsPerPage` from the caller and renders the shell without it.
 */
export const DataTable = <DataType,>(props: TableProps<DataType>) => {
  if (props.mode === "server") {
    return <TableShell<DataType> {...props} clientPager={null} />;
  }

  return <ClientPagedTable<DataType> {...props} />;
};

const ClientPagedTable = <DataType,>(props: DataTableClientProps<DataType>) => {
  const clientPager = usePagination({
    initialPage: props.pagination?.initialPage ?? PAGINATION_DEFAULTS.INITIAL_PAGE,
    initialRowsPerPage: props.pagination?.rowsPerPage ?? PAGINATION_DEFAULTS.ROWS_PER_PAGE,
  });

  return <TableShell<DataType> {...props} clientPager={clientPager} />;
};

const TableShell = <DataType,>(props: TableShellProps<DataType>) => {
  const {
    id,
    data,
    columns: _columns,
    isLoading = false,
    blockerError,
    errors,
    sort,
    isRowPinned,
    emptyListComponent,
    handleRowClick,
    rowProps,
    expandable,
    blockerComponent,
    slots,
    settings,
    outlined = true,
    minWidth = TABLE_WIDTH_DEFAULTS.TABLE_MIN_WIDTH,
    containerProps,
    clientPager,
  } = props;

  // Narrow through `props.mode` explicitly; a destructured discriminant does not narrow its siblings.
  const isServerMode = props.mode === "server";
  const serverPagination = props.mode === "server" ? props.pagination : undefined;
  const clientPagination = props.mode === "server" ? undefined : props.pagination;
  const selection = props.mode === "server" ? undefined : props.selection;
  const filterFunction = props.mode === "server" ? undefined : props.filterFunction;

  const isNarrow = useIsNarrow();
  const { columns, toggleColumnVisibility } = useColumnSync(_columns, id);

  const showPager = (serverPagination ? serverPagination.show : clientPagination?.show) ?? PAGINATION_DEFAULTS.SHOW;

  const selectionSettings: TableSelection<DataType> = React.useMemo(
    () => ({
      selected: selection?.selected ?? [],
      isRowSelectable: selection?.isRowSelectable ?? SELECTION_DEFAULTS.IS_ROW_SELECTABLE,
      getRowUnselectableReason: selection?.getRowUnselectableReason,
      isRowSelected: selection?.isRowSelected,
      handleSelectAll: selection?.handleSelectAll,
      handleSelectRow: selection?.handleSelectRow,
      renderSelectionActions: selection?.renderSelectionActions,
    }),
    [
      selection?.getRowUnselectableReason,
      selection?.handleSelectAll,
      selection?.handleSelectRow,
      selection?.isRowSelectable,
      selection?.isRowSelected,
      selection?.renderSelectionActions,
      selection?.selected,
    ]
  );

  const tableSettings: TableSettingsType = React.useMemo(
    () => ({
      show: settings?.show ?? TABLE_SETTINGS_DEFAULTS.SHOW,
    }),
    [settings?.show]
  );

  const clientPage = clientPager?.page ?? 0;
  const clientRowsPerPage = clientPager?.rowsPerPage ?? PAGINATION_DEFAULTS.ROWS_PER_PAGE;

  const sortController = useTableSort<DataType>(columns, sort, isRowPinned);

  const filteredData = useFilteredData<DataType>({
    data,
    isLoading,
    error: blockerError,
    filterFunction,
    comparator: sortController.comparator,
  });

  const isFilteredDataLoading = filteredData === null;

  const isEmptyFilterResult = React.useMemo(() => {
    if (isServerMode) {
      return false;
    }
    if (isLoading && isFilteredDataLoading) {
      return false;
    }

    return !!data?.length && !filteredData?.length;
  }, [isServerMode, data, isLoading, isFilteredDataLoading, filteredData]);

  // Server mode: `data` is the page, rendered in one slice from row 0. The `rowsPerPage`
  // floor sets the skeleton row count while `data` is empty and loading.
  // Client mode with the pager hidden: ignore any stray `?page=N` from the URL and render
  // the full dataset in one slice. The `clientRowsPerPage` floor keeps skeleton row count
  // sensible while filteredData is null.
  const paginationHidden = !showPager;
  const effectivePage = isServerMode || paginationHidden ? 0 : clientPage;
  let effectiveRowsPerPage = clientRowsPerPage;
  if (serverPagination) {
    effectiveRowsPerPage = data.length || serverPagination.rowsPerPage;
  } else if (paginationHidden) {
    effectiveRowsPerPage = Math.max(filteredData?.length ?? 0, clientRowsPerPage);
  }

  const isPageOutOfBounds = React.useMemo(() => {
    if (serverPagination) {
      // Known total only: a cursor page and an unknown total have no bound to check.
      const { totalCount } = serverPagination;
      if (paginationHidden || !isKnownTotal(totalCount) || totalCount === 0) {
        return false;
      }
      return serverPagination.page >= Math.ceil(totalCount / serverPagination.rowsPerPage);
    }

    if (paginationHidden || !filteredData || filteredData.length === 0) {
      return false;
    }
    return clientPage >= Math.ceil(filteredData.length / clientRowsPerPage);
  }, [serverPagination, filteredData, clientPage, clientRowsPerPage, paginationHidden]);

  const activePage =
    isServerMode || (filteredData !== null && filteredData.length < effectiveRowsPerPage) ? 0 : effectivePage;

  const paginatedData = React.useMemo(() => {
    if (!filteredData) {
      return {
        items: [],
        count: 0,
      };
    }

    if (isServerMode) {
      return {
        items: filteredData,
        count: filteredData.length,
      };
    }

    const items = filteredData.slice(
      effectivePage * effectiveRowsPerPage,
      effectivePage * effectiveRowsPerPage + effectiveRowsPerPage
    );

    return {
      items,
      count: items?.length,
    };
  }, [isServerMode, effectivePage, filteredData, effectiveRowsPerPage]);

  const selectablePageItems = React.useMemo(
    () =>
      selectionSettings.isRowSelectable
        ? paginatedData.items.filter(selectionSettings.isRowSelectable)
        : paginatedData.items,
    [paginatedData.items, selectionSettings.isRowSelectable]
  );

  // Current page only.
  const selectedPageItemCount = React.useMemo(
    () => (selectionSettings.isRowSelected ? selectablePageItems.filter(selectionSettings.isRowSelected).length : 0),
    [selectablePageItems, selectionSettings.isRowSelected]
  );

  const validSelectedCount = React.useMemo(() => {
    if (!selectionSettings.isRowSelected) {
      return selectionSettings.selected?.length ?? 0;
    }

    return data?.filter(selectionSettings.isRowSelected).length ?? 0;
  }, [selectionSettings.selected, selectionSettings.isRowSelected, data]);

  const _handleSelectAllClick = React.useMemo(() => {
    if (!selectionSettings.handleSelectAll || !filteredData || !filteredData.length) {
      return null;
    }

    return (event: React.ChangeEvent<HTMLInputElement>) =>
      selectionSettings.handleSelectAll?.(event, selectablePageItems);
  }, [selectionSettings, filteredData, selectablePageItems]);

  const shouldShowSelectionColumn = React.useMemo(() => {
    // Only show selection column when we have actual data rows to display
    // Don't show it for empty states, loading, or errors
    if (!selectionSettings.handleSelectRow) {
      return false;
    }
    if (isLoading || isFilteredDataLoading) {
      return false;
    }
    if (blockerError || blockerComponent) {
      return false;
    }
    if (filteredData === null || filteredData.length === 0) {
      return false;
    }
    return true;
  }, [
    selectionSettings.handleSelectRow,
    isLoading,
    isFilteredDataLoading,
    blockerError,
    blockerComponent,
    filteredData,
  ]);

  const resize = useColumnResize({
    tableId: id,
    columns,
    showExpandColumn: !!expandable,
    showSelectionColumn: shouldShowSelectionColumn,
    minTableWidth: minWidth,
  });

  const renderColumnResizer = React.useCallback(
    (columnId: string, atEnd: boolean) => {
      const resizerProps = resize.getResizerProps(columnId);
      return resizerProps && <ColumnResizer {...resizerProps} atEnd={atEnd} />;
    },
    [resize]
  );

  // Forwards the new size only. The caller's size callback owns the page reset.
  const onServerPageChange = serverPagination?.onPageChange;
  const onServerRowsPerPageChange = serverPagination?.onRowsPerPageChange;

  const handleServerChangePage = React.useCallback(
    (_event: unknown, nextPage: number) => {
      onServerPageChange?.(nextPage);
    },
    [onServerPageChange]
  );

  const handleServerChangeRowsPerPage = React.useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      onServerRowsPerPageChange?.(parseInt(event.target.value, 10));
    },
    [onServerRowsPerPageChange]
  );

  const renderHeader = React.useCallback(() => {
    if (!slots?.header && !tableSettings.show) return null;

    return (
      <div className={cn(outlined ? "px-5" : "", "pt-5")}>
        <div className="grid grid-cols-[1fr_auto] items-center gap-4">
          <div>
            {slots?.header &&
              (isNarrow ? (
                <div {...slots.header.slotProps}>
                  <Sheet>
                    <SheetTrigger asChild>
                      <Button variant="outline" size="sm">
                        <SlidersHorizontal className="size-4" />
                        Filters
                      </Button>
                    </SheetTrigger>
                    <SheetContent side="right">
                      <SheetHeader>
                        <SheetTitle>Filters</SheetTitle>
                        <SheetDescription>Filter the rows of this table.</SheetDescription>
                      </SheetHeader>
                      <div className="flex flex-col gap-4 px-4">{slots.header.component}</div>
                    </SheetContent>
                  </Sheet>
                </div>
              ) : (
                <div
                  {...slots.header.slotProps}
                  className={cn("grid grid-cols-12 gap-4", slots.header.slotProps?.className)}
                >
                  {slots.header.component}
                </div>
              ))}
          </div>
          <div className="mt-6">
            {tableSettings.show && (
              <TableSettings
                columns={columns}
                onToggleColumn={toggleColumnVisibility}
                columnWidthReset={resize.reset}
              />
            )}
          </div>
        </div>
        {slots?.header?.summary && <div className="mt-3">{slots.header.summary}</div>}
      </div>
    );
  }, [isNarrow, slots?.header, tableSettings.show, columns, toggleColumnVisibility, outlined, resize.reset]);

  return (
    <div
      {...containerProps}
      className={cn(`bg-card w-full text-sm ${outlined ? "rounded-md shadow-sm" : ""}`, containerProps?.className)}
    >
      <div className="flex flex-col gap-2">
        {renderHeader()}
        <div className={cn(outlined && "px-5")}>
          {selectionSettings.renderSelectionActions && validSelectedCount > 0 && (
            <div className="bg-muted flex items-center gap-4 px-5 py-4">
              <p className="min-w-38 text-base">{validSelectedCount} item(s) selected</p>
              <div className="flex items-center gap-2">
                {selectionSettings.renderSelectionActions(validSelectedCount)}
              </div>
            </div>
          )}
          <div className="border-border w-full overflow-hidden rounded-md border">
            <TableUI style={{ minWidth }}>
              <TableColgroup
                columns={columns}
                getColProps={resize.getColProps}
                showExpandColumn={!!expandable}
                showSelectionColumn={shouldShowSelectionColumn}
              />

              <TableHead
                columns={columns}
                sortBy={sortController.sortBy}
                order={sortController.order}
                onSort={sortController.requestSort}
                selectableRowCount={selectablePageItems.length}
                selectedRowCount={selectedPageItemCount}
                handleSelectAllClick={_handleSelectAllClick}
                showExpandColumn={!!expandable}
                showSelectionColumn={shouldShowSelectionColumn}
                renderColumnResizer={renderColumnResizer}
              />
              <TableBody
                columns={columns}
                data={isPageOutOfBounds ? [] : filteredData}
                blockerError={blockerError}
                errors={errors}
                isLoading={isLoading}
                selection={selectionSettings}
                expandable={expandable}
                handleRowClick={handleRowClick}
                rowProps={rowProps}
                emptyListComponent={
                  isPageOutOfBounds ? (
                    <div className="text-muted-foreground py-8 text-center">
                      <p className="mb-2 text-lg font-medium">Page not found</p>
                      <p className="text-sm">The requested page does not exist. Please navigate to a valid page.</p>
                    </div>
                  ) : (
                    emptyListComponent
                  )
                }
                page={activePage}
                rowsPerPage={effectiveRowsPerPage}
                isEmptyFilterResult={isEmptyFilterResult}
                blockerComponent={blockerComponent}
              />
            </TableUI>
          </div>
        </div>
        {showPager && (
          <div className="m-0 px-5 pb-5">
            {serverPagination ? (
              <TablePagination
                totalCount={serverPagination.totalCount}
                hasNextPage={serverPagination.hasNextPage}
                pageItemCount={data.length}
                page={serverPagination.page}
                rowsPerPage={serverPagination.rowsPerPage}
                handleChangePage={handleServerChangePage}
                handleChangeRowsPerPage={handleServerChangeRowsPerPage}
                showRowsPerPage={Boolean(serverPagination.onRowsPerPageChange)}
              />
            ) : (
              clientPager && (
                <TablePagination
                  totalCount={filteredData?.length}
                  pageItemCount={paginatedData.count}
                  page={activePage}
                  rowsPerPage={clientRowsPerPage}
                  handleChangePage={clientPager.handleChangePage}
                  handleChangeRowsPerPage={clientPager.handleChangeRowsPerPage}
                  showRowsPerPage
                />
              )
            )}
          </div>
        )}
        {slots?.footer && slots.footer.component}
      </div>
    </div>
  );
};
