import { Badge, type BadgeProps } from "@/core/components/ui/badge";
import type { ViolationAnalysis } from "@my-project/shared";

interface ViolationAnalysisStateBadgeProps {
  state: ViolationAnalysis["analysisState"];
}

const stateVariants: Record<string, BadgeProps["variant"]> = {
  APPROVED: "success",
  REJECTED: "error",
  NOT_SET: "neutral",
};

/**
 * Badge component displaying policy violation analysis state (APPROVED, REJECTED, etc.)
 */
export function ViolationAnalysisStateBadge({ state }: ViolationAnalysisStateBadgeProps) {
  return <Badge variant={stateVariants[state] || "neutral"}>{state.replace(/_/g, " ")}</Badge>;
}
