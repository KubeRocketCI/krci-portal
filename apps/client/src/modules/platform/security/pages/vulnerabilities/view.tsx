import { ShieldAlert } from "lucide-react";
import { PageContentWrapper } from "@/core/components/PageContentWrapper";
import { PageWrapper } from "@/core/components/PageWrapper";
import { router } from "@/core/router";
import { useClusterStore } from "@/k8s/store";
import { findingsBreadcrumbs } from "@/modules/platform/security/components/defectdojo/findingsBreadcrumbs";
import { withPageSearch } from "@/modules/platform/security/components/defectdojo/searchParams";
import { Vulnerabilities } from "./components/Vulnerabilities";
import { PATH_VULNERABILITIES_FULL, routeVulnerabilities, type Search } from "./route";
import type { PageSearch } from "./utils/search";

export default function VulnerabilitiesPageContent() {
  const params = routeVulnerabilities.useParams();
  const search = routeVulnerabilities.useSearch();
  const namespace = useClusterStore((state) => state.defaultNamespace);

  const handleSearchChange = (patch: PageSearch) =>
    void router.navigate({ to: PATH_VULNERABILITIES_FULL, params, search: withPageSearch<Search>(patch) });

  return (
    <PageWrapper breadcrumbs={findingsBreadcrumbs(params.clusterName, "Vulnerabilities")}>
      <PageContentWrapper
        icon={ShieldAlert}
        title="Vulnerabilities"
        description="Vulnerability findings of the platform in DefectDojo, most severe first"
      >
        <Vulnerabilities
          search={{ page: search.page, rowsPerPage: search.rowsPerPage }}
          onSearchChange={handleSearchChange}
          namespace={namespace}
          clusterName={params.clusterName}
        />
      </PageContentWrapper>
    </PageWrapper>
  );
}
