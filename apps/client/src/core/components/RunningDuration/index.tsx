import { useRunningDuration } from "@/core/hooks/useRunningDuration";

interface RunningDurationProps {
  startTime: string;
  endTime?: string;
}

export function RunningDuration({ startTime, endTime }: RunningDurationProps) {
  return useRunningDuration(startTime, endTime);
}
