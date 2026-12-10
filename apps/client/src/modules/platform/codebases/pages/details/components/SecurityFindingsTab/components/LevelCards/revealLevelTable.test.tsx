import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { revealElement } from "@/core/utils/reveal";
import { revealLevelTable } from "./revealLevelTable";

vi.mock("@/core/utils/reveal", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/core/utils/reveal")>()),
  revealElement: vi.fn(),
}));

function Page({ withTable = true }: { withTable?: boolean }) {
  return (
    <>
      <a href="#security-findings-image" onClick={(event) => revealLevelTable(event, "security-findings-image")}>
        Image scans
      </a>
      {withTable && <section id="security-findings-image" tabIndex={-1} data-testid="table" />}
    </>
  );
}

describe("revealLevelTable", () => {
  beforeEach(() => {
    vi.mocked(revealElement).mockClear();
  });

  it("brings the table to the top by a vertical scroll with no mark, keeps the URL, and moves the focus to it", () => {
    render(<Page />);

    const notCancelled = fireEvent.click(screen.getByRole("link", { name: "Image scans" }));

    expect(notCancelled).toBe(false);
    expect(revealElement).toHaveBeenCalledWith(screen.getByTestId("table"), {
      block: "start",
      axis: "vertical",
      mark: false,
    });
    expect(document.activeElement).toBe(screen.getByTestId("table"));
  });

  it("leaves a modified click to the browser", () => {
    render(<Page />);

    const notCancelled = fireEvent.click(screen.getByRole("link", { name: "Image scans" }), { ctrlKey: true });

    expect(notCancelled).toBe(true);
    expect(revealElement).not.toHaveBeenCalled();
  });

  it("leaves the link to the browser when its table is not on the page", () => {
    render(<Page withTable={false} />);

    expect(fireEvent.click(screen.getByRole("link", { name: "Image scans" }))).toBe(true);
    expect(revealElement).not.toHaveBeenCalled();
  });
});
