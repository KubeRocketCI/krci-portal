import { Shield } from "lucide-react";
import { PageContentWrapper } from "@/core/components/PageContentWrapper";
import { PageWrapper } from "@/core/components/PageWrapper";
import { router } from "@/core/router";
import { useClusterStore } from "@/k8s/store";
import { SecurityOverview } from "./components/SecurityOverview";
import { PATH_SECURITY_OVERVIEW_FULL, routeSecurityOverview, tabSearch, type OverviewTab } from "./route";

export default function SecurityOverviewPageContent() {
  const params = routeSecurityOverview.useParams();
  const { tab } = routeSecurityOverview.useSearch();
  const namespace = useClusterStore((state) => state.defaultNamespace);

  // A tab is a region of the page, not a new page: the scroll stays where it is.
  const handleTabChange = (next: OverviewTab) =>
    void router.navigate({
      to: PATH_SECURITY_OVERVIEW_FULL,
      params,
      search: (previous) => tabSearch(previous, next),
      resetScroll: false,
    });

  return (
    <PageWrapper breadcrumbs={[{ label: "Security" }, { label: "Findings" }, { label: "Overview" }]}>
      <PageContentWrapper
        icon={Shield}
        title="Security Overview"
        description="Findings of the platform in DefectDojo by level, namespace and project"
      >
        <SecurityOverview
          tab={tab}
          onTabChange={handleTabChange}
          namespace={namespace}
          clusterName={params.clusterName}
        />
      </PageContentWrapper>
    </PageWrapper>
  );
}
