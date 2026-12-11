import type { IssueSeverity } from "@my-project/shared";
import { BadgeRoot } from "@/core/components/ui/badge";
import { getSeverityBadgeClasses } from "@/modules/platform/security/constants/severity";
import { getSeverityConfig } from "../../utils/severityConfig";

interface IssueSeverityBadgeProps {
  severity: IssueSeverity;
}

export function IssueSeverityBadge({ severity }: IssueSeverityBadgeProps) {
  const { icon: Icon, severity: level } = getSeverityConfig(severity);
  return (
    <BadgeRoot variant={null} className={getSeverityBadgeClasses(level).combined}>
      <Icon />
      {severity}
    </BadgeRoot>
  );
}
