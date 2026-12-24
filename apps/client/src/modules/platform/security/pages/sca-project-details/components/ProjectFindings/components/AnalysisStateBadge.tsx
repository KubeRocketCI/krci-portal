import { Badge, type BadgeProps } from "@/core/components/ui/badge";
import type { FindingAnalysis } from "@my-project/shared";

interface AnalysisStateBadgeProps {
  state: FindingAnalysis["state"];
}

const stateVariants: Record<string, BadgeProps["variant"]> = {
  EXPLOITABLE: "error",
  IN_TRIAGE: "info",
  FALSE_POSITIVE: "success",
  NOT_AFFECTED: "success",
  RESOLVED: "success",
};

/**
 * Badge component displaying finding analysis state
 */
export function AnalysisStateBadge({ state }: AnalysisStateBadgeProps) {
  if (state === "NOT_SET") {
    return <Badge variant="neutral">NOT ANALYZED</Badge>;
  }

  return <Badge variant={stateVariants[state] || "neutral"}>{state.replace(/_/g, " ")}</Badge>;
}
