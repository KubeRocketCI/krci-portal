import { cn } from "@/core/utils/classname";
import { getCvssScoreColorClass } from "@/modules/platform/security/constants/severity";

interface CvssScoreProps {
  score: number | undefined;
}

export function CvssScore({ score }: CvssScoreProps) {
  if (score === undefined) {
    return <span className="text-muted-foreground text-sm">N/A</span>;
  }

  return <span className={cn("font-semibold", getCvssScoreColorClass(score))}>{score.toFixed(1)}</span>;
}
