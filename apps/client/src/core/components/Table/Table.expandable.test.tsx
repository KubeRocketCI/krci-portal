import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DataTable } from "./index";
import { TableColumn, TableExpandable } from "./types";

// Reads router state, which this test does not stand up.
vi.mock("@/core/hooks/usePagination", () => ({
  usePagination: vi.fn(() => ({
    page: 0,
    rowsPerPage: 25,
    handleChangePage: vi.fn(),
    handleChangeRowsPerPage: vi.fn(),
  })),
}));

interface Scan {
  id: string;
  title: string;
}

const columns: TableColumn<Scan>[] = [
  {
    id: "title",
    label: "Title",
    data: { render: ({ data }) => data.title },
    cell: { baseWidth: 100 },
  },
];

const data: Scan[] = [
  { id: "scan:0f3a", title: "registry/app on branch main" },
  { id: "scan:91bc", title: "registry/app on branch release" },
];

function ExpandableTable({ getRowName }: Pick<TableExpandable<Scan>, "getRowName">) {
  const [expandedRowIds, setExpandedRowIds] = React.useState<Set<string | number>>(new Set());

  return (
    <DataTable<Scan>
      id="expandableTest"
      columns={columns}
      data={data}
      pagination={{ show: false }}
      expandable={{
        getRowId: (row) => row.id,
        getRowName,
        expandedRowIds,
        onExpandedRowsChange: setExpandedRowIds,
        expandedRowRender: (row) => <p>Details of {row.title}</p>,
      }}
    />
  );
}

describe("DataTable - expandable rows", () => {
  it("names each expand button by the row name", () => {
    render(<ExpandableTable getRowName={(row) => row.title} />);

    expect(screen.getByRole("button", { name: "Expand row registry/app on branch main" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expand row registry/app on branch release" })).toBeInTheDocument();
  });

  it("falls back to the row id when the table gives no row name", () => {
    render(<ExpandableTable />);

    expect(screen.getByRole("button", { name: "Expand row scan:0f3a" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expand row scan:91bc" })).toBeInTheDocument();
  });

  it("falls back to the row id when the row name is empty", () => {
    render(<ExpandableTable getRowName={() => ""} />);

    expect(screen.getByRole("button", { name: "Expand row scan:0f3a" })).toBeInTheDocument();
  });

  it("changes the name when the row opens and closes", async () => {
    const user = userEvent.setup();
    render(<ExpandableTable getRowName={(row) => row.title} />);

    await user.click(screen.getByRole("button", { name: "Expand row registry/app on branch main" }));

    expect(screen.getByText("Details of registry/app on branch main")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Collapse row registry/app on branch main" }));
    expect(screen.queryByText("Details of registry/app on branch main")).toBeNull();
    expect(screen.getByRole("button", { name: "Expand row registry/app on branch main" })).toBeInTheDocument();
  });
});
