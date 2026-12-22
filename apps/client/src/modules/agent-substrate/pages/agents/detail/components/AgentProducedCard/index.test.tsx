import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RUNNING_REVIEW_RUN, RUNNING_REVIEW_RUNS } from "../../../../../__fixtures__/storyReviewRuns";
import { LatestRun, ReviewRunIcons } from ".";

vi.mock("@/core/components/Table/components/CellLink", () => ({
  CellLink: ({ "aria-label": label }: { "aria-label"?: string }) => <a href="/" aria-label={label} />,
  CellExternalLink: () => null,
}));

describe("review run durations", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse(RUNNING_REVIEW_RUN.startedAt!) + 65_000 });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("grow for a running run without new data", () => {
    render(
      <>
        <LatestRun run={RUNNING_REVIEW_RUN} />
        <ReviewRunIcons
          mergeRequest={RUNNING_REVIEW_RUNS.mergeRequests[0]}
          codebase={{ name: "test-go-app", namespace: "krci" }}
        />
      </>
    );
    expect(screen.getByText(/ · 1m 5s$/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^test-go-app-review-x7k2p · Running · 1m 5s$/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^test-go-app-review-f2 · Failed · 3m 30s$/ })).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(10_000));

    expect(screen.getByText(/ · 1m 15s$/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^test-go-app-review-x7k2p · Running · 1m 15s$/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^test-go-app-review-f2 · Failed · 3m 30s$/ })).toBeInTheDocument();
  });
});
