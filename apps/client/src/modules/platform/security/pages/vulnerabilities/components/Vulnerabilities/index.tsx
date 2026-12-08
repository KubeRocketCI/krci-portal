import { useStore } from "@tanstack/react-form";
import { Card } from "@/core/components/ui/card";
import { FindingFilter } from "@/modules/platform/security/components/defectdojo/FindingFilter";
import { VULNERABILITY_CONTROLS } from "@/modules/platform/security/components/defectdojo/FindingFilter/constants";
import { useFindingFilter } from "@/modules/platform/security/components/defectdojo/FindingFilter/hooks/useFindingFilter";
import { PlatformFindingsList } from "@/modules/platform/security/components/defectdojo/PlatformFindingsList";
import { useVulnerabilities } from "../../hooks/useVulnerabilities";
import { useVulnerabilitiesInput } from "../../hooks/useVulnerabilitiesInput";
import type { PageSearch } from "../../utils/search";

export interface VulnerabilitiesProps {
  /** The page keys of the URL. The filters are the form's. */
  search: PageSearch;
  onSearchChange: (patch: PageSearch) => void;
  /** The installation namespace: its Stages, Applications and Codebases. */
  namespace: string;
  /** The portal cluster the row links open in. */
  clusterName: string;
}

export function Vulnerabilities({
  search: pageSearch,
  onSearchChange,
  namespace: installationNamespace,
  clusterName,
}: VulnerabilitiesProps) {
  const { form } = useFindingFilter();
  const level = useStore(form.store, (state) => state.values.level);
  const input = useVulnerabilitiesInput(pageSearch, installationNamespace);
  const list = useVulnerabilities(input);

  return (
    <div className="space-y-4">
      <FindingFilter filterControls={VULNERABILITY_CONTROLS[level]} installationNamespace={installationNamespace} />
      <Card className="p-4">
        <PlatformFindingsList
          query={list}
          input={input}
          columns={input.level === "code" ? "code" : "image"}
          caption="Vulnerability findings"
          name="Vulnerabilities"
          what="vulnerability findings"
          onPageChange={(page) => onSearchChange({ page: page + 1 })}
          onRowsPerPageChange={(rowsPerPage) => onSearchChange({ rowsPerPage, page: undefined })}
          clusterName={clusterName}
        />
      </Card>
    </div>
  );
}
