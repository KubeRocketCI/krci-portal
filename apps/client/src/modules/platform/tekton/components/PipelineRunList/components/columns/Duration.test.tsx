import { act, render } from "@testing-library/react";
import { createMockPipelineRun } from "@my-project/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useColumns } from "../../hooks/useColumns";
import { columnNames } from "../../constants";

vi.mock("@/core/router", () => ({ router: { navigate: vi.fn() } }));
vi.mock("@/core/providers/Dialog/hooks", () => ({ useDialogOpener: () => vi.fn() }));

const pipelineRun = createMockPipelineRun({
  name: "build-1",
  pipelineType: "build",
  status: "running",
  startTime: "2025-01-01T00:00:00Z",
});

function DurationCell() {
  return useColumns()
    .find(({ id }) => id === columnNames.TIME)!
    .data.render({ data: pipelineRun } as never);
}

describe("PipelineRun list duration", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2025-01-01T00:01:05Z") });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("grows for a running PipelineRun without new data", () => {
    const { container } = render(<DurationCell />);
    expect(container).toHaveTextContent(/^1m 5s$/);

    act(() => vi.advanceTimersByTime(10_000));

    expect(container).toHaveTextContent(/^1m 15s$/);
  });
});
