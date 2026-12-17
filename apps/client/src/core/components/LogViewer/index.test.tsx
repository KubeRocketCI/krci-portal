import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { renderInActivity } from "@/test/utils/activity";
import { LogViewer } from "./index";

// Capture the props LazyLog is rendered with, and expose a fake virtua
// list handle via `listRef` so the scroll controls have something to call.
const scrollTo = vi.fn();
const lazyLogProps: Record<string, unknown>[] = [];
let lazyLogInstances = 0;
let currentTheme = "light";

vi.mock("@melloware/react-logviewer", () => ({
  LazyLog: React.forwardRef<unknown, Record<string, unknown>>(function MockLazyLog(props, ref) {
    lazyLogProps.push(props);
    React.useState(() => ++lazyLogInstances);
    const [lines, setLines] = React.useState<string[]>([]);
    React.useImperativeHandle(ref, () => ({
      listRef: { current: { scrollTo, scrollSize: 5000 } },
      appendLines: (newLines: string[]) => setLines((previous) => [...previous, ...newLines]),
      clear: () => setLines([]),
    }));
    return <div data-testid="lazylog">{lines.join("\n")}</div>;
  }),
}));

vi.mock("@/core/hooks/useTheme", () => ({ useTheme: () => currentTheme }));

beforeEach(() => {
  scrollTo.mockClear();
  lazyLogProps.length = 0;
  lazyLogInstances = 0;
  currentTheme = "light";
});

describe("LogViewer inside <Activity>", () => {
  it("mounts a fresh static LazyLog when a hidden tab is shown", () => {
    const { reshow } = renderInActivity(() => <LogViewer content={"a\nb"} />);
    expect(lazyLogInstances).toBe(1);

    reshow();

    expect(lazyLogInstances).toBe(2);
  });

  it("keeps the streaming LazyLog instance when a hidden tab is shown", () => {
    const { reshow } = renderInActivity(() => <LogViewer streaming />);

    reshow();

    expect(lazyLogInstances).toBe(1);
  });
});

describe("LogViewer theme changes", () => {
  it("keeps already streamed lines when the theme changes in either direction", () => {
    const ref = React.createRef<{ appendLines: (lines: string[]) => void; clear: () => void }>();
    const { rerender } = render(<LogViewer streaming ref={ref} />);

    act(() => ref.current?.appendLines(["first line"]));
    expect(screen.getByTestId("lazylog")).toHaveTextContent("first line");

    currentTheme = "dark";
    rerender(<LogViewer streaming ref={ref} />);
    expect(screen.getByTestId("lazylog")).toHaveTextContent("first line");
    expect(lazyLogInstances).toBe(1);

    act(() => ref.current?.appendLines(["second line"]));
    currentTheme = "light";
    rerender(<LogViewer streaming ref={ref} />);
    expect(screen.getByTestId("lazylog").textContent).toBe("first line\nsecond line");
    expect(lazyLogInstances).toBe(1);
  });
});

describe("LogViewer scroll controls", () => {
  it("renders To top / To bottom controls when static content is present", () => {
    render(<LogViewer content={"line 1\nline 2"} />);
    expect(screen.getByLabelText("Scroll to top")).toBeInTheDocument();
    expect(screen.getByLabelText("Scroll to bottom")).toBeInTheDocument();
  });

  it("does not render scroll controls when there is no content", () => {
    render(<LogViewer content="" emptyMessage="No logs" />);
    expect(screen.queryByLabelText("Scroll to top")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Scroll to bottom")).not.toBeInTheDocument();
  });

  it("scrolls to the very top when To top is clicked", async () => {
    const user = userEvent.setup();
    render(<LogViewer content={"a\nb\nc"} />);
    await user.click(screen.getByLabelText("Scroll to top"));
    expect(scrollTo).toHaveBeenCalledWith(0);
  });

  it("scrolls to the very bottom (scrollSize) when To bottom is clicked", async () => {
    const user = userEvent.setup();
    render(<LogViewer content={"a\nb\nc"} />);
    await user.click(screen.getByLabelText("Scroll to bottom"));
    expect(scrollTo).toHaveBeenCalledWith(5000);
  });

  it("keeps scroll controls visible across a stream clear in streaming mode (no flicker on reload)", async () => {
    const ref = React.createRef<{ appendLines: (l: string[]) => void; clear: () => void }>();
    // renderControls keeps the toolbar row mounted (as live callers always do).
    render(<LogViewer streaming ref={ref} renderControls={() => <span>controls</span>} />);

    ref.current?.appendLines(["live line"]);
    expect(await screen.findByLabelText("Scroll to bottom")).toBeInTheDocument();

    // Switching container clears the stream — controls must NOT disappear.
    ref.current?.clear();
    expect(screen.getByLabelText("Scroll to top")).toBeInTheDocument();
    expect(screen.getByLabelText("Scroll to bottom")).toBeInTheDocument();
  });

  it("resumes auto-follow after clear() even if follow was paused (no frozen viewport on reload)", async () => {
    const user = userEvent.setup();
    const ref = React.createRef<{ appendLines: (l: string[]) => void; clear: () => void }>();
    render(<LogViewer streaming ref={ref} renderControls={() => <span>controls</span>} />);

    ref.current?.appendLines(["live line"]);
    await user.click(await screen.findByLabelText("Scroll to top"));
    expect(lazyLogProps.at(-1)?.follow).toBe(false);

    // Switching container clears the stream; follow must resume for the new one.
    ref.current?.clear();
    await waitFor(() => expect(lazyLogProps.at(-1)?.follow).toBe(true));
  });

  it("orders the toolbar: left controls → built-in controls → right-aligned controls", () => {
    render(
      <LogViewer
        content={"a\nb"}
        renderLeftControls={() => <span>LEFT</span>}
        renderControls={() => <span>RIGHT</span>}
      />
    );
    const left = screen.getByText("LEFT");
    const top = screen.getByLabelText("Scroll to top");
    const right = screen.getByText("RIGHT");
    expect(left.compareDocumentPosition(top) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(top.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("pauses follow on To top and resumes it on To bottom in streaming mode", async () => {
    const user = userEvent.setup();
    const ref = React.createRef<{ appendLines: (l: string[]) => void; clear: () => void }>();
    render(<LogViewer streaming ref={ref} />);

    // Surface streamed content so the controls render.
    ref.current?.appendLines(["live line"]);

    await user.click(await screen.findByLabelText("Scroll to top"));
    // Latest render of the streaming LazyLog should have follow disabled.
    expect(lazyLogProps.at(-1)?.follow).toBe(false);

    await user.click(screen.getByLabelText("Scroll to bottom"));
    expect(lazyLogProps.at(-1)?.follow).toBe(true);
    expect(scrollTo).toHaveBeenCalledWith(5000);
  });
});
