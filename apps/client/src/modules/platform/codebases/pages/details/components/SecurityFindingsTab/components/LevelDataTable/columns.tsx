import type { TableColumn } from "@/core/components/Table/types";
import { NO_VALUE } from "@/modules/platform/security/components/defectdojo/constants";
import { formatScanTime } from "@/modules/platform/security/components/defectdojo/utils";

/** The Image tag column of a level table, shown where its section holds it (`shownColumns`). */
export function tagColumn<Row>(
  tagOf: (row: Row) => string | undefined,
  cell: TableColumn<Row>["cell"]
): TableColumn<Row> {
  return {
    id: "tag",
    label: "Image tag",
    data: { render: ({ data }) => <span className="break-all">{tagOf(data) || NO_VALUE}</span> },
    cell,
  };
}

/** The Last upload column of a level table, shown where its section holds it (`shownColumns`). */
export function uploadedColumn<Row>(
  dateOf: (row: Row) => string | undefined,
  cell: TableColumn<Row>["cell"]
): TableColumn<Row> {
  return {
    id: "uploaded",
    label: "Last upload",
    data: {
      render: ({ data }) => {
        const date = dateOf(data);
        return <span>{date ? formatScanTime(date) : NO_VALUE}</span>;
      },
    },
    cell,
  };
}
