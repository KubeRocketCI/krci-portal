import React from "react";
import { formatDuration } from "@/core/utils/date-humanize";

const TICK_MS = 10_000;

export function useRunningDuration(startTime: string | undefined, endTime?: string): string | null {
  const [, tick] = React.useReducer((count: number) => count + 1, 0);
  const isRunning = !!startTime && !endTime;

  React.useEffect(() => {
    if (!isRunning) return;
    // A hidden `<Activity>` stops the interval and keeps the old text.
    tick();
    const interval = setInterval(tick, TICK_MS);
    return () => clearInterval(interval);
  }, [isRunning]);

  return formatDuration(startTime, endTime);
}
