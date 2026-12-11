import type { CSSProperties } from "react";
import { cn } from "@/core/utils/classname";
import {
  getSeverityBadgeClasses,
  SEVERITY_COLORS,
  type SeverityLevel,
} from "@/modules/platform/security/constants/severity";
import { RISK_SCORE_COLORS } from "../../../sca/constants/colors";

interface SeverityCalloutProps {
  severity: "critical" | "high" | "medium" | "low" | "unassigned" | "riskScore";
  label: string;
  value: number;
}

interface Tone {
  className?: string;
  labelClassName?: string;
  style: CSSProperties;
}

function severityTone(level: SeverityLevel): Tone {
  return { className: getSeverityBadgeClasses(level).combined, style: { borderLeftColor: SEVERITY_COLORS[level] } };
}

const TONES: Record<SeverityCalloutProps["severity"], Tone> = {
  critical: severityTone("CRITICAL"),
  high: severityTone("HIGH"),
  medium: severityTone("MEDIUM"),
  low: severityTone("LOW"),
  unassigned: severityTone("UNASSIGNED"),
  riskScore: {
    labelClassName: "text-muted-foreground",
    style: { backgroundColor: RISK_SCORE_COLORS.BACKGROUND, borderLeftColor: RISK_SCORE_COLORS.BORDER },
  },
};

export function SeverityCallout({ severity, label, value }: SeverityCalloutProps) {
  const tone = TONES[severity];

  return (
    <div className={cn("rounded-lg border-l-4 p-3", tone.className)} style={tone.style}>
      <div className={cn("text-xs", tone.labelClassName)}>{label}</div>
      <div className="text-2xl font-bold">{severity === "riskScore" ? value.toFixed(1) : value}</div>
    </div>
  );
}
