import { ColorSwatch } from "@/modules/platform/security/components/shared/ColorSwatch";
import { DEPENDENCY_TRACK_SEVERITIES } from "@/modules/platform/security/constants/severity";
import { DependencyTrackMetricsListProps } from "./types";

/**
 * @example
 * <DependencyTrackMetricsList metrics={project?.metrics} />
 */
export function DependencyTrackMetricsList({ metrics }: DependencyTrackMetricsListProps) {
  if (!metrics) return null;

  return (
    <div className="flex items-center gap-6">
      {DEPENDENCY_TRACK_SEVERITIES.map(({ key, label, color }) => (
        <div key={key} className="flex items-center gap-2">
          <ColorSwatch color={color} className="size-3 rounded-full" />
          <span className="text-muted-foreground text-sm">
            {label}: <span className="text-foreground font-medium">{metrics[key] || 0}</span>
          </span>
        </div>
      ))}
    </div>
  );
}
