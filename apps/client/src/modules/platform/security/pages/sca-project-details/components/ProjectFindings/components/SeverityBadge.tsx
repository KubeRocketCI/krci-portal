import { SeverityBadge as SharedSeverityBadge } from "@/modules/platform/security/components/shared/SeverityBadge";

interface SeverityBadgeProps {
  severity: string | undefined;
}

export function SeverityBadge({ severity }: SeverityBadgeProps) {
  return <SharedSeverityBadge severity={severity || "UNKNOWN"} variant="solid" />;
}
