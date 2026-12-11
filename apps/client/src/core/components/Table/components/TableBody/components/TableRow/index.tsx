import { Checkbox } from "@/core/components/ui/checkbox";
import React from "react";
import { TableCellUI, TableRowUI } from "@/core/components/ui/table";
import { TableRowProps } from "./types";
import { TABLE_CELL_DEFAULTS } from "@/core/components/Table/constants";
import { isColumnVisible } from "@/core/components/Table/utils";
import { ChevronRight, ChevronDown } from "lucide-react";
import { Button } from "@/core/components/ui/button";
import { cn } from "@/core/utils/classname";
import { TextWithTooltip } from "@/core/components/TextWithTooltip";
import { ConditionalWrapper } from "@/core/components/ConditionalWrapper";
import { Tooltip } from "@/core/components/ui/tooltip";

export const TableRow = <DataType,>({
  item,
  columns,
  rowProps,
  handleRowClick,
  handleSelectRowClick,
  isRowSelected,
  isRowSelectable,
  unselectableReason,
  isExpandable,
  isExpanded,
  rowName,
  onToggleExpand,
  expandedContent,
}: TableRowProps<DataType>) => {
  const selectableRowProps = (row: DataType, isSelected: boolean): React.HTMLAttributes<HTMLTableRowElement> => {
    // If row is expandable, don't make the whole row clickable (only chevron should expand)
    if (isExpandable) {
      return {
        className: cn(isSelected && "bg-accent"),
      };
    }

    return handleRowClick
      ? {
          role: "radio",
          "aria-checked": isSelected,
          tabIndex: -1,
          onClick: (event: React.MouseEvent<HTMLTableRowElement>) => {
            handleRowClick(event, row);
          },
          className: cn("cursor-pointer", isSelected && "bg-accent"),
        }
      : {};
  };

  const getJustifyClass = (align?: string) => {
    switch (align) {
      case "center":
        return "justify-center";
      case "right":
        return "justify-end";
      default:
        return "justify-start";
    }
  };

  const visibleColumnsCount = columns.filter((col) => col.cell?.show !== false).length;
  const totalColumnsCount = visibleColumnsCount + (handleSelectRowClick ? 1 : 0) + (isExpandable ? 1 : 0);

  const selectableProps = selectableRowProps(item, !!isRowSelected);

  return (
    <>
      <TableRowUI {...rowProps} {...selectableProps} className={cn(selectableProps.className, rowProps?.className)}>
        {isExpandable && (
          <TableCellUI className="w-10 px-1 py-2">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              aria-label={rowName === undefined ? undefined : `${isExpanded ? "Collapse" : "Expand"} row ${rowName}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleExpand?.();
              }}
            >
              {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            </Button>
          </TableCellUI>
        )}
        {!!handleSelectRowClick && (
          <TableCellUI className="px-1 py-2 text-center">
            <ConditionalWrapper
              condition={!!unselectableReason}
              wrapper={(children) => (
                <Tooltip title={unselectableReason}>
                  <span
                    tabIndex={0}
                    className="focus-visible:ring-ring inline-flex cursor-not-allowed rounded-[4px] focus-visible:ring-2 focus-visible:outline-none"
                  >
                    {children}
                  </span>
                </Tooltip>
              )}
            >
              <Checkbox
                aria-label={unselectableReason ?? "Select row"}
                className={unselectableReason ? "pointer-events-none" : undefined}
                checked={isRowSelected}
                onCheckedChange={(checked) => {
                  const syntheticEvent = {
                    currentTarget: { checked },
                    stopPropagation: () => {},
                    preventDefault: () => {},
                  } as unknown as React.MouseEvent<HTMLButtonElement>;
                  handleSelectRowClick(syntheticEvent, item);
                }}
                disabled={!isRowSelectable}
              />
            </ConditionalWrapper>
          </TableCellUI>
        )}
        {columns.map((column) => {
          const { id, data, cell } = column;
          if (!isColumnVisible(column)) return null;

          const props = {
            ...TABLE_CELL_DEFAULTS.PROPS,
            ...cell?.props,
          };

          const alignClass = props?.align === "center" ? "text-center" : props?.align === "right" ? "text-right" : "";
          const paddingClass = "py-2 px-3";

          const rendered = data.render({ data: item });
          const content =
            typeof rendered === "string" || typeof rendered === "number" ? (
              <TextWithTooltip text={rendered} />
            ) : (
              rendered
            );

          return (
            <TableCellUI key={id} className={`${paddingClass} ${alignClass} overflow-hidden`}>
              {/* `min-w-0` on the wrapper and on its child lets content shrink to the column, so `truncate` bites. The cell clips the rest. */}
              <div
                className={`flex w-full min-w-0 items-center text-sm [&>*]:min-w-0 ${getJustifyClass(props?.align)}`}
              >
                {content}
              </div>
            </TableCellUI>
          );
        })}
      </TableRowUI>
      {isExpandable && isExpanded && expandedContent && (
        <TableRowUI>
          <TableCellUI colSpan={totalColumnsCount} className="border-t-0 p-0">
            <div className="bg-muted/30 border-border border-t p-4">{expandedContent}</div>
          </TableCellUI>
        </TableRowUI>
      )}
    </>
  );
};
