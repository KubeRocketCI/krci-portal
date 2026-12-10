import { FindingFilter } from "@/modules/platform/security/components/defectdojo/FindingFilter";
import { SECRET_CONTROLS } from "@/modules/platform/security/components/defectdojo/FindingFilter/constants";
import { useTileSelection } from "@/modules/platform/security/components/defectdojo/SeverityTiles/useTileSelection";
import { NotConfiguredState, UnreachableState } from "@/modules/platform/security/components/defectdojo/StateBlocks";
import { useExposedSecretsInputs } from "../../hooks/useExposedSecretsInputs";
import { useSecretsSection } from "../../hooks/useSecretsSection";
import { outageOf } from "../../utils/sectionState";
import type { PageSearch } from "../../utils/search";
import { SecretsSection } from "../SecretsSection";

export interface ExposedSecretsProps {
  /** The page keys of the URL. The filters are the form's. */
  search: PageSearch;
  onSearchChange: (patch: PageSearch) => void;
  /** The installation namespace: its Stages, Applications and Codebases. */
  namespace: string;
  clusterName: string;
}

export function ExposedSecrets({ search, onSearchChange, namespace, clusterName }: ExposedSecretsProps) {
  const inputs = useExposedSecretsInputs(search, namespace);
  const code = useSecretsSection(inputs.code);
  const runtime = useSecretsSection(inputs.runtime);
  const { selection, select } = useTileSelection();

  const retry = () => {
    code.retry();
    runtime.retry();
  };
  const onRowsPerPageChange = (rowsPerPage: number) =>
    onSearchChange({ rowsPerPage, codePage: undefined, runtimePage: undefined });

  // Both sections read one DefectDojo: a missing or failing connection is the whole page, with no bar and no heading,
  // since the options of the bar come from the same DefectDojo.
  const outage = outageOf([...code.answers, ...runtime.answers]);
  if (outage === "notConfigured") {
    return <NotConfiguredState />;
  }
  if (outage === "unreachable") {
    return (
      <UnreachableState
        what="Exposed secrets"
        wholePage
        onRetry={retry}
        isRetrying={code.isFetching || runtime.isFetching}
      />
    );
  }

  return (
    <div className="space-y-6">
      <FindingFilter filterControls={SECRET_CONTROLS} installationNamespace={namespace} />
      <SecretsSection
        level="code"
        input={inputs.code}
        section={code}
        selection={selection}
        onSelect={select}
        onPageChange={(page) => onSearchChange({ codePage: page + 1 })}
        onRowsPerPageChange={onRowsPerPageChange}
        clusterName={clusterName}
      />
      <SecretsSection
        level="runtime"
        input={inputs.runtime}
        section={runtime}
        selection={selection}
        onSelect={select}
        onPageChange={(page) => onSearchChange({ runtimePage: page + 1 })}
        onRowsPerPageChange={onRowsPerPageChange}
        clusterName={clusterName}
      />
    </div>
  );
}
