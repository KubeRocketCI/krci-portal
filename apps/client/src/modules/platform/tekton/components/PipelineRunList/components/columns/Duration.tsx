import { Tooltip } from "@/core/components/ui/tooltip";
import { useRunningDuration } from "@/core/hooks/useRunningDuration";
import { formatTimestamp } from "@/core/utils/date-humanize";
import { PipelineRun } from "@my-project/shared";

export const DurationColumn = ({ pipelineRun }: { pipelineRun: PipelineRun }) => {
  const { startTime, completionTime } = pipelineRun.status ?? {};
  const duration = useRunningDuration(startTime, completionTime);

  if (!duration) {
    return null;
  }

  const tooltipContent = (
    <div className="flex flex-col gap-1">
      {completionTime && (
        <div>
          <span className="font-medium">Finished at: </span>
          <span>{formatTimestamp(completionTime)}</span>
        </div>
      )}
      <div>
        <span className="font-medium">Duration: </span>
        <span>{duration}</span>
      </div>
    </div>
  );

  return (
    <Tooltip title={tooltipContent} delayDuration={500}>
      <span className="text-sm">
        {duration.split(" ").map((part, i) => (
          <span key={i} className={part.endsWith("s") ? "text-muted-foreground" : undefined}>
            {i > 0 ? " " : ""}
            {part}
          </span>
        ))}
      </span>
    </Tooltip>
  );
};
