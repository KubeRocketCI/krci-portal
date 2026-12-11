import { ChevronRight, Zap, Pause } from "lucide-react";
import { StageTriggerType, stageTriggerType } from "@my-project/shared";
import { cn } from "@/core/utils/classname";

interface HorizontalFlowConnectorProps {
  triggerType: StageTriggerType;
  isFirst?: boolean;
}

/** The status colour draws the border and the tint; the text takes a shade that holds 4.5:1 on that tint in both themes. */
const TRIGGER_BADGE = {
  auto: {
    Icon: Zap,
    label: "Auto",
    className: "border-status-success/20 bg-status-success/10 text-emerald-700 dark:text-emerald-300",
  },
  manual: {
    Icon: Pause,
    label: "Manual",
    className: "border-status-suspended/20 bg-status-suspended/10 text-violet-700 dark:text-violet-300",
  },
} as const;

export function HorizontalFlowConnector({ triggerType, isFirst = false }: HorizontalFlowConnectorProps) {
  const isAuto = triggerType === stageTriggerType.Auto || triggerType === stageTriggerType["Auto-stable"];
  const { Icon, label, className } = isAuto ? TRIGGER_BADGE.auto : TRIGGER_BADGE.manual;

  return (
    <div className="flex flex-shrink-0 items-center px-2">
      <div className="flex items-center gap-1">
        {!isFirst && <div className="bg-border h-px w-6" />}
        <div className={cn("flex items-center gap-1 rounded-full border px-2 py-1 text-xs", className)}>
          <Icon className="size-3" />
          <span className="whitespace-nowrap">{label}</span>
        </div>
        <div className="bg-border h-px w-2" />
        <ChevronRight className="text-muted-foreground size-4" />
      </div>
    </div>
  );
}
