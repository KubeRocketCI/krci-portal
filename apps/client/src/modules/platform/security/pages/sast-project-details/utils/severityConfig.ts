import { AlertCircle, AlertOctagon, AlertTriangle, Info, XCircle, type LucideIcon } from "lucide-react";
import { IssueSeverity } from "@my-project/shared";
import type { SeverityLevel } from "@/modules/platform/security/constants/severity";

/**
 * The icon of a Sonar severity and the portal severity whose chip colors it takes, matched by hue.
 */
export const SEVERITY_CONFIG = {
  BLOCKER: { icon: XCircle, severity: "CRITICAL" },
  CRITICAL: { icon: AlertOctagon, severity: "CRITICAL" },
  MAJOR: { icon: AlertTriangle, severity: "HIGH" },
  MINOR: { icon: AlertCircle, severity: "MEDIUM" },
  INFO: { icon: Info, severity: "LOW" },
} as const satisfies Record<IssueSeverity, { icon: LucideIcon; severity: SeverityLevel }>;

/**
 * Get severity configuration by severity level
 */
export function getSeverityConfig(severity: IssueSeverity) {
  return SEVERITY_CONFIG[severity] || SEVERITY_CONFIG.INFO;
}
