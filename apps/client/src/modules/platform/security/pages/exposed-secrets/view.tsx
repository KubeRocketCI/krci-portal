import { KeyRound } from "lucide-react";
import { PageContentWrapper } from "@/core/components/PageContentWrapper";
import { PageWrapper } from "@/core/components/PageWrapper";
import { router } from "@/core/router";
import { useClusterStore } from "@/k8s/store";
import { findingsBreadcrumbs } from "@/modules/platform/security/components/defectdojo/findingsBreadcrumbs";
import { withPageSearch } from "@/modules/platform/security/components/defectdojo/searchParams";
import { ExposedSecrets } from "./components/ExposedSecrets";
import { PATH_EXPOSED_SECRETS_FULL, routeExposedSecrets, type Search } from "./route";
import type { PageSearch } from "./utils/search";

export default function ExposedSecretsPageContent() {
  const params = routeExposedSecrets.useParams();
  const search = routeExposedSecrets.useSearch();
  const namespace = useClusterStore((state) => state.defaultNamespace);

  const handleSearchChange = (patch: PageSearch) =>
    void router.navigate({ to: PATH_EXPOSED_SECRETS_FULL, params, search: withPageSearch<Search>(patch) });

  return (
    <PageWrapper breadcrumbs={findingsBreadcrumbs(params.clusterName, "Exposed Secrets")}>
      <PageContentWrapper
        icon={KeyRound}
        title="Exposed Secrets"
        description="Secret findings of the platform in DefectDojo, in the code and in running containers"
      >
        <ExposedSecrets
          search={{ codePage: search.codePage, runtimePage: search.runtimePage, rowsPerPage: search.rowsPerPage }}
          onSearchChange={handleSearchChange}
          namespace={namespace}
          clusterName={params.clusterName}
        />
      </PageContentWrapper>
    </PageWrapper>
  );
}
