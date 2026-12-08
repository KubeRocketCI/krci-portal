import type { Breadcrumb } from "@/core/components/PageWrapper/types";
import { PATH_SECURITY_OVERVIEW_FULL } from "@/modules/platform/security/pages/overview/route";

/** For a Findings page other than the Overview, whose own "Findings" crumb stays unlinked. */
export function findingsBreadcrumbs(clusterName: string, leaf: string): Breadcrumb[] {
  return [
    { label: "Security" },
    { label: "Findings", route: { to: PATH_SECURITY_OVERVIEW_FULL, params: { clusterName } } },
    { label: leaf },
  ];
}
