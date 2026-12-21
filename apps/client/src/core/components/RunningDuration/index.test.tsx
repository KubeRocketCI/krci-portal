import { render } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RunningDuration } from ".";

const START = "2025-01-01T00:00:00Z";

describe("RunningDuration", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2025-01-01T00:00:01Z") });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the final duration and stops the timer when the end time arrives", () => {
    const { container, rerender } = render(<RunningDuration startTime={START} />);
    expect(vi.getTimerCount()).toBe(1);

    rerender(<RunningDuration startTime={START} endTime="2025-01-01T00:06:12Z" />);

    expect(container).toHaveTextContent(/^6m 12s$/);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("shows the current duration when a hidden tab opens again", () => {
    const duration = <RunningDuration startTime={START} />;
    const { container, rerender } = render(<Activity mode="visible">{duration}</Activity>);

    rerender(<Activity mode="hidden">{duration}</Activity>);
    vi.setSystemTime(new Date("2025-01-01T00:08:00Z"));
    rerender(<Activity mode="visible">{duration}</Activity>);

    expect(container).toHaveTextContent(/^8m$/);
  });
});
