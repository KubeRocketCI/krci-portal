import { getSeverityBadgeClasses } from "@/modules/platform/security/constants/severity";

interface SummaryStatItem {
  label: string;
  value: number;
  colorClass: string;
}

interface AuditSummary {
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
}

interface VulnSummary extends AuditSummary {
  unknownCount: number;
}

const stat = (label: string, value: number, severity: string): SummaryStatItem => ({
  label,
  value,
  colorClass: getSeverityBadgeClasses(severity).text,
});

export function getAuditSummaryStats(summary: AuditSummary): SummaryStatItem[] {
  return [
    stat("Critical", summary.criticalCount, "CRITICAL"),
    stat("High", summary.highCount, "HIGH"),
    stat("Medium", summary.mediumCount, "MEDIUM"),
    stat("Low", summary.lowCount, "LOW"),
  ];
}

export function getVulnSummaryStats(summary: VulnSummary): SummaryStatItem[] {
  return [...getAuditSummaryStats(summary), stat("Unknown", summary.unknownCount, "UNKNOWN")];
}
