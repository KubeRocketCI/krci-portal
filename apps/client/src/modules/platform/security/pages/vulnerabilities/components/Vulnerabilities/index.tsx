import { useStore } from "@tanstack/react-form";
import { Card } from "@/core/components/ui/card";
import { LEVEL_META } from "@/modules/platform/security/components/defectdojo/constants";
import { FindingFilter } from "@/modules/platform/security/components/defectdojo/FindingFilter";
import { VULNERABILITY_CONTROLS } from "@/modules/platform/security/components/defectdojo/FindingFilter/constants";
import { useFindingFilter } from "@/modules/platform/security/components/defectdojo/FindingFilter/hooks/useFindingFilter";
import { exposedSecretsSearchOf } from "@/modules/platform/security/components/defectdojo/crossLinks";
import { ExposedSecretsLink } from "@/modules/platform/security/components/defectdojo/ListLinks";
import { PlatformFindingsList } from "@/modules/platform/security/components/defectdojo/PlatformFindingsList";
import { TilesSkeleton } from "@/modules/platform/security/components/defectdojo/SeverityTiles";
import { useTileSelection } from "@/modules/platform/security/components/defectdojo/SeverityTiles/useTileSelection";
import {
  LoadFailedState,
  NoScanDataState,
  NotConfiguredState,
  UnreachableState,
} from "@/modules/platform/security/components/defectdojo/StateBlocks";
import { useVulnerabilities } from "../../hooks/useVulnerabilities";
import { useVulnerabilitiesInput } from "../../hooks/useVulnerabilitiesInput";
import { useVulnerabilitiesSummary } from "../../hooks/useVulnerabilitiesSummary";
import { listInputOf, pageState, showsList } from "../../utils/pageState";
import type { PageSearch } from "../../utils/search";
import { SummaryBlocks } from "../SummaryBlocks";

const SECRETS_LINK_TEXT = "Exposed secrets in this scope";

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
  const summary = useVulnerabilitiesSummary(input);
  const state = pageState(summary);
  const listInput = listInputOf(input, state);
  const list = useVulnerabilities(listInput, { enabled: showsList(state) });
  const { selection, select } = useTileSelection();

  const isRetrying = summary.isFetching || list.isFetching;
  const retry = () => {
    void summary.refetch();
    if (showsList(state)) {
      void list.refetch();
    }
  };

  // DefectDojo is not connected or does not answer: nothing on the page can be read, so the page is the state.
  if (state.kind === "notConfigured") {
    return <NotConfiguredState />;
  }
  if (state.kind === "unreachable") {
    return <UnreachableState what="Vulnerabilities" wholePage onRetry={retry} isRetrying={isRetrying} />;
  }

  const secretsSearch = exposedSecretsSearchOf(input);
  const secretsLink = secretsSearch && (
    <ExposedSecretsLink
      clusterName={clusterName}
      search={secretsSearch}
      label={SECRETS_LINK_TEXT}
      text={SECRETS_LINK_TEXT}
    />
  );

  return (
    <div className="space-y-4">
      <FindingFilter filterControls={VULNERABILITY_CONTROLS[level]} installationNamespace={installationNamespace} />
      {state.kind === "loading" && <TilesSkeleton />}
      {state.kind === "loadFailed" && (
        <LoadFailedState message={summary.error?.message ?? ""} onRetry={retry} isRetrying={isRetrying} />
      )}
      {state.kind === "noScanData" && (
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <NoScanDataState
            producer={LEVEL_META[input.level].producer}
            what={LEVEL_META[input.level].findings}
            subject="this scope"
          />
          {secretsLink}
        </div>
      )}
      {state.kind === "blocks" && (
        <SummaryBlocks
          parts={state.parts}
          level={input.level}
          findingState={input.state}
          selection={selection}
          onSelect={select}
          scoped={state.scoped}
          searching={input.search !== undefined}
          action={secretsLink}
        />
      )}
      {showsList(state) && (
        <Card className="p-4">
          <PlatformFindingsList
            query={list}
            input={listInput}
            columns={input.level === "code" ? "code" : "image"}
            caption="Vulnerability findings"
            name="Vulnerabilities"
            what="vulnerability findings"
            // The scan names a finding under its id at Image only, where a list holds two.
            scanTypeOf={input.level === "image" ? (finding) => finding.scanType : undefined}
            onPageChange={(page) => onSearchChange({ page: page + 1 })}
            onRowsPerPageChange={(rowsPerPage) => onSearchChange({ rowsPerPage, page: undefined })}
            clusterName={clusterName}
          />
        </Card>
      )}
    </div>
  );
}
