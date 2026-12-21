import React from "react";
import { formatDuration } from "@/core/utils/date-humanize";

const TICK_MS = 10_000;

interface RunningDurationProps {
  startTime: string;
  endTime?: string;
}

export function RunningDuration({ startTime, endTime }: RunningDurationProps) {
  const [, tick] = React.useReducer((count: number) => count + 1, 0);

  React.useEffect(() => {
    if (endTime) return;
    // A hidden `<Activity>` stops the interval and keeps the old text.
    tick();
    const interval = setInterval(tick, TICK_MS);
    return () => clearInterval(interval);
  }, [endTime]);

  return formatDuration(startTime, endTime);
}
