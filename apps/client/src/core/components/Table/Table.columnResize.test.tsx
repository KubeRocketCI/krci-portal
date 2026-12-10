import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DataTable } from "./index";
import { TABLE_WIDTH_DEFAULTS } from "./constants";
import { TableColumn } from "./types";
import {
  HANDLE_SELECTOR,
  Row,
  colFor,
  column,
  dragHandle,
  handleFor,
  readTableSettings,
  seedTableSettings,
} from "./testUtils";
import { stubResizeObserver } from "@/test/utils/resize-observer";
import { renderInActivity } from "@/test/utils/activity";
import { TABLE_CONTAINER_SLOT } from "@/core/components/ui/table/constants";

/**
 * DOM-level coverage of the commit path: asserts on `<col>` style, not hook state.
 * Guards the `TableColgroup` memo bail-out.
 */

// Reads router state, which this test does not stand up.
vi.mock("@/core/hooks/usePagination", () => ({
  usePagination: vi.fn(() => ({
    page: 0,
    rowsPerPage: 25,
    handleChangePage: vi.fn(),
    handleChangeRowsPerPage: vi.fn(),
  })),
}));

const TABLE_ID = "commitTest";

const columns = [column("name", 40), column("status", 30), column("actions", 30)];

const data: Row[] = [{ name: "alpha" }, { name: "beta" }];

const renderTable = () =>
  render(<DataTable<Row> id={TABLE_ID} columns={columns} data={data} pagination={{ show: false }} />);

describe("column resize commit path", () => {
  beforeEach(() => {
    localStorage.clear();
    stubResizeObserver();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    document.body.className = "";
  });

  it("renders one <col> per visible column plus a handle in each header", () => {
    const { container } = renderTable();

    expect(container.querySelectorAll("col")).toHaveLength(3);
    // Every column is resizable, including the last.
    expect(container.querySelectorAll(HANDLE_SELECTOR)).toHaveLength(3);
  });

  const colSum = (container: HTMLElement) =>
    [...container.querySelectorAll("col")].reduce((sum, col) => sum + parseInt(col.style.width, 10), 0);

  it("floors a table at TABLE_MIN_WIDTH and seeds its columns to it", () => {
    const { container } = renderTable();

    expect(container.querySelector("table")?.style.minWidth).toBe(`${TABLE_WIDTH_DEFAULTS.TABLE_MIN_WIDTH}px`);
    expect(colSum(container)).toBe(TABLE_WIDTH_DEFAULTS.TABLE_MIN_WIDTH);
  });

  it("floors a table at its own minWidth and seeds its columns to it", () => {
    const { container } = render(
      <DataTable<Row> id={TABLE_ID} columns={columns} data={data} pagination={{ show: false }} minWidth={680} />
    );

    expect(container.querySelector("table")?.style.minWidth).toBe("680px");
    expect(colSum(container)).toBe(680);
  });

  it("seeds its columns again when its minWidth changes and the container keeps its width", () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (this: HTMLElement) {
      return this.dataset.slot === TABLE_CONTAINER_SLOT ? 612 : 0;
    });
    const table = (minWidth: number) => (
      <DataTable<Row> id={TABLE_ID} columns={columns} data={data} pagination={{ show: false }} minWidth={minWidth} />
    );
    const { container, rerender } = render(table(704));
    expect(colSum(container)).toBe(704);

    rerender(table(480));

    expect(colSum(container)).toBe(612);
  });

  it("puts the handle of the last column inside the table's edge, and centres the others on their boundary", () => {
    const { container } = renderTable();
    const handles = [0, 1, 2].map((index) => handleFor(container, index));

    expect(handles.slice(0, 2).map((handle) => handle.className.includes("translate-x-1/2"))).toEqual([true, true]);
    expect(handles[2]).not.toHaveClass("translate-x-1/2");
    expect(handles[2]).toHaveClass("justify-end");
  });

  it("gives every <col> an explicit width", () => {
    const { container } = renderTable();

    for (let index = 0; index < 3; index += 1) {
      expect(colFor(container, index).style.width).not.toBe("");
    }
  });

  it("moves the <col> and persists the width on drag", () => {
    const { container } = renderTable();
    const before = parseInt(colFor(container, 0).style.width, 10);

    dragHandle(handleFor(container, 0), 150);

    expect(parseInt(colFor(container, 0).style.width, 10)).toBe(before + 150);
    expect(readTableSettings()[TABLE_ID].name.width).toBe(before + 150);
  });

  it("restores the <col> in the DOM on double-click", () => {
    const { container } = renderTable();
    const before = colFor(container, 0).style.width;

    dragHandle(handleFor(container, 0), 150);
    expect(colFor(container, 0).style.width).not.toBe(before);

    act(() => {
      handleFor(container, 0).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    });

    // The regression guard for the memo bail-out: state changed, so the DOM must follow.
    expect(colFor(container, 0).style.width).toBe(before);
    expect(readTableSettings()[TABLE_ID]).toBeUndefined();
  });

  it("clamps a drag to the column floor", () => {
    const { container } = renderTable();

    dragHandle(handleFor(container, 0), -99999);

    expect(parseInt(colFor(container, 0).style.width, 10)).toBe(TABLE_WIDTH_DEFAULTS.MIN);
  });

  it("applies a persisted width on mount", () => {
    seedTableSettings({ [TABLE_ID]: { name: { id: "name", width: 777 } } });

    const { container } = renderTable();

    expect(colFor(container, 0).style.width).toBe("777px");
  });

  it("restores every <col> from the Columns dropdown", async () => {
    const user = userEvent.setup();
    const { container } = renderTable();
    const before = [0, 1, 2].map((index) => colFor(container, index).style.width);

    dragHandle(handleFor(container, 0), 150);
    dragHandle(handleFor(container, 1), 90);
    expect(colFor(container, 0).style.width).not.toBe(before[0]);

    await user.click(screen.getByRole("button", { name: /columns/i }));
    await user.click(await screen.findByText("Reset column widths"));

    expect([0, 1, 2].map((index) => colFor(container, index).style.width)).toEqual(before);
    expect(readTableSettings()[TABLE_ID]).toBeUndefined();
  });

  it("disables the reset item until a column has been resized", async () => {
    const user = userEvent.setup();
    const { container } = renderTable();

    await user.click(screen.getByRole("button", { name: /columns/i }));
    expect(await screen.findByText("Reset column widths")).toHaveAttribute("aria-disabled", "true");

    await user.keyboard("{Escape}");
    dragHandle(handleFor(container, 0), 150);

    await user.click(screen.getByRole("button", { name: /columns/i }));
    expect(await screen.findByText("Reset column widths")).not.toHaveAttribute("aria-disabled", "true");
  });

  it("clips each data cell to its column and lets its content shrink", () => {
    const { container } = renderTable();
    const cells = Array.from(container.querySelectorAll("tbody td"));

    expect(cells.length).toBeGreaterThan(0);
    for (const cell of cells) {
      expect(cell.className).toContain("overflow-hidden");
      expect(cell.firstElementChild?.className).toContain("min-w-0");
    }
  });

  it("wraps a string return in a clamped <p>, but leaves an element return untouched", () => {
    const stringVsElementColumns: TableColumn<Row>[] = [
      { ...column("text", 40), data: { render: ({ data }) => data.name } },
      { ...column("element", 40), data: { render: () => <span>ok</span> } },
    ];

    const { container } = render(
      <DataTable<Row> id="stringVsElement" columns={stringVsElementColumns} data={data} pagination={{ show: false }} />
    );

    const [textCell, elementCell] = container.querySelectorAll("tbody tr:first-child td");
    expect(textCell.querySelector("p.line-clamp-1")).not.toBeNull();
    expect(elementCell.querySelector("p.line-clamp-1")).toBeNull();
  });

  it('renders a render() return of 0 as the text "0"', () => {
    const numberColumns: TableColumn<Row>[] = [{ ...column("count", 40), data: { render: () => 0 } }];

    const { container } = render(
      <DataTable<Row> id="numberZero" columns={numberColumns} data={data} pagination={{ show: false }} />
    );

    expect(container.querySelector("tbody td")?.textContent).toBe("0");
  });

  it("toggles the resizing class on the body for the duration of a drag", () => {
    const { container } = renderTable();
    const handle = handleFor(container, 0);

    act(() => {
      handle.dispatchEvent(new MouseEvent("pointerdown", { clientX: 0, bubbles: true }));
    });
    // Literal on purpose: must match the `.krci-resizing *` rule in tailwind.css.
    expect(document.body.classList.contains("krci-resizing")).toBe(true);

    act(() => {
      document.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }));
    });
    expect(document.body.classList.contains("krci-resizing")).toBe(false);
  });

  describe("inside <Activity>", () => {
    it("observes the container again when a hidden tab is shown", () => {
      const resizeObserver = stubResizeObserver();
      const { container, reshow } = renderInActivity(() => (
        <DataTable<Row> id={TABLE_ID} columns={columns} data={data} pagination={{ show: false }} />
      ));
      const tableContainer = container.querySelector<HTMLElement>(`[data-slot="${TABLE_CONTAINER_SLOT}"]`)!;
      const observersBefore = resizeObserver.callbacks.length;

      reshow();

      const widthBefore = colFor(container, 0).style.width;
      act(() => {
        Object.defineProperty(tableContainer, "clientWidth", { value: 4000, configurable: true });
        for (const callback of resizeObserver.callbacks.slice(observersBefore)) {
          callback([], {} as ResizeObserver);
        }
      });

      expect(colFor(container, 0).style.width).not.toBe(widthBefore);
    });
  });
});
