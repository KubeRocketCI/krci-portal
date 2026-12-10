import { useId } from "react";
import type { ExposedSecretsRequest } from "@my-project/shared";
import { Card } from "@/core/components/ui/card";
import {
  LEVEL_META,
  RUNTIME_WITHOUT_MITIGATED_NOTE,
} from "@/modules/platform/security/components/defectdojo/constants";
import { vulnerabilitiesSearchOf } from "@/modules/platform/security/components/defectdojo/crossLinks";
import { VulnerabilitiesLink } from "@/modules/platform/security/components/defectdojo/ListLinks";
import { PlatformFindingsList } from "@/modules/platform/security/components/defectdojo/PlatformFindingsList";
import { TilesSkeleton } from "@/modules/platform/security/components/defectdojo/SeverityTiles";
import { PartBlock } from "@/modules/platform/security/components/defectdojo/SeverityTiles/PartBlock";
import type { TileSelection } from "@/modules/platform/security/components/defectdojo/SeverityTiles/tiles";
import { LoadFailedState, NoScanDataState } from "@/modules/platform/security/components/defectdojo/StateBlocks";
import type { useSecretsSection } from "../../hooks/useSecretsSection";
import type { SecretsLevel } from "../../utils/counts";
import { showsCrossLink, showsList } from "../../utils/sectionState";

const TITLES: Record<SecretsLevel, string> = {
  code: "Secrets in source code",
  runtime: "Secrets in running containers",
};

/** The noun phrase after "for" in "has not reported Code findings for ...". */
const NO_SCAN_SUBJECTS: Record<SecretsLevel, string> = {
  code: "the projects in view",
  runtime: "the namespaces in view",
};

export interface SecretsSectionProps {
  level: SecretsLevel;
  /** `null`: the list is not asked for, as Runtime under Mitigated. */
  input: ExposedSecretsRequest | null;
  section: ReturnType<typeof useSecretsSection>;
  /** The severity of the page: both sections show it as pressed. */
  selection: TileSelection;
  onSelect: (selection: TileSelection) => void;
  onPageChange: (page: number) => void;
  onRowsPerPageChange: (rowsPerPage: number) => void;
  clusterName: string;
}

/** One list of secrets: its heading with the link to its vulnerabilities, its tiles, and the list in a Card. */
export function SecretsSection({
  level,
  input,
  section,
  selection,
  onSelect,
  onPageChange,
  onRowsPerPageChange,
  clusterName,
}: SecretsSectionProps) {
  const headingId = useId();
  const { state, list } = section;
  const Icon = LEVEL_META[level].icon;
  const title = TITLES[level];
  const linkText = `${LEVEL_META[level].label} vulnerabilities in this scope`;

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h3 id={headingId} className="text-foreground flex items-center gap-2 text-sm font-semibold">
          <Icon className="size-4" aria-hidden />
          {title}
        </h3>
        {input && showsCrossLink(state) && (
          <VulnerabilitiesLink
            clusterName={clusterName}
            search={vulnerabilitiesSearchOf(input)}
            label={linkText}
            text={linkText}
          />
        )}
      </div>

      {state.kind === "mitigated" && <p className="text-muted-foreground text-sm">{RUNTIME_WITHOUT_MITIGATED_NOTE}</p>}
      {state.kind === "loading" && <TilesSkeleton />}
      {state.kind === "loadFailed" && (
        <LoadFailedState message={state.message} onRetry={section.retry} isRetrying={section.isFetching} />
      )}
      {state.kind === "noScanData" && (
        <NoScanDataState
          producer={LEVEL_META[level].producer}
          what={LEVEL_META[level].findings}
          subject={NO_SCAN_SUBJECTS[level]}
        />
      )}
      {input && (state.kind === "tiles" || state.kind === "status") && (
        <PartBlock
          part={state.part}
          level={level}
          findingState={input.state}
          selection={selection}
          onSelect={onSelect}
        />
      )}

      {input && showsList(state) && (
        <Card className="p-4">
          <PlatformFindingsList
            query={list}
            input={input}
            columns="code"
            caption={title}
            name={title}
            what="secret findings"
            onPageChange={onPageChange}
            onRowsPerPageChange={onRowsPerPageChange}
            clusterName={clusterName}
          />
        </Card>
      )}
    </section>
  );
}
