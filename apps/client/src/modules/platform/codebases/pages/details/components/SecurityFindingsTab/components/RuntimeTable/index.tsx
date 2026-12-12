import React from "react";
import type { CodebaseFindingsInput, RuntimeLevel } from "@my-project/shared";
import { revealElement } from "@/core/utils/reveal";
import { TABLE } from "@/k8s/constants/tables";
import { useClusterStore } from "@/k8s/store";
import { LEVEL_META } from "@/modules/platform/security/components/defectdojo/constants";
import { ENVIRONMENT_SUBJECT, noScanSentence } from "@/modules/platform/security/components/defectdojo/copy";
import { NoScanDataState } from "@/modules/platform/security/components/defectdojo/StateBlocks";
import { NO_ENVIRONMENT_HINT } from "../../constants";
import { useShownColumns } from "../../hooks/useShownColumns";
import { largestTotal } from "../../levels";
import type { SecurityFindingsFocus } from "../../types";
import { isFocusedEnvironment } from "../../utils";
import { LevelDataTable } from "../LevelDataTable";
import { LevelTable } from "../LevelTable";
import { RuntimeFindings } from "../RuntimeFindings";
import { useColumns } from "./hooks/useColumns";
import { runningContainer, runtimeTableRowName, runtimeTableRows, type RuntimeTableRow } from "./rows";

const RUNTIME = LEVEL_META.runtime;

export interface RuntimeTableProps {
  codebase: CodebaseFindingsInput;
  runtime: RuntimeLevel;
  /** Its first row is brought to the middle of the window on arrival, and nothing marks it. */
  focus: SecurityFindingsFocus | null;
}

function ExpandedRow({ codebase, row }: { codebase: CodebaseFindingsInput; row: RuntimeTableRow }) {
  const container = runningContainer(row);
  if (container) {
    return <RuntimeFindings codebase={codebase} environment={row.environment} container={container} />;
  }
  return (
    <p className="text-muted-foreground text-sm">
      {row.kind === "noScanData"
        ? noScanSentence("runtime", ENVIRONMENT_SUBJECT)
        : "This container is not running. Its findings are not counted."}
    </p>
  );
}

/** The containers of the project in every Environment, a row each; an Environment with no runtime test is one row. */
export function RuntimeTable({ codebase, runtime, focus }: RuntimeTableProps) {
  const clusterName = useClusterStore((state) => state.clusterName);
  const [sectionRef, shown] = useShownColumns();
  const arrivalRowId = React.useId();
  const rows = React.useMemo(() => runtimeTableRows(runtime.environments), [runtime.environments]);
  const max = largestTotal(rows.map((row) => runningContainer(row)?.vulnerabilities?.counts));
  const columns = useColumns({ shown, max, clusterName, namespace: codebase.namespace });
  const arrivalRow = rows.find((row) => isFocusedEnvironment(row.environment, focus))?.id;
  const focusKey = focus && `${focus.cdPipeline}/${focus.stage}`;
  const revealedFor = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (arrivalRow === undefined || revealedFor.current === focusKey) return;
    const frame = window.requestAnimationFrame(() => {
      revealedFor.current = focusKey;
      revealElement(document.getElementById(arrivalRowId), { block: "center", axis: "vertical", mark: false });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [arrivalRow, arrivalRowId, focusKey]);

  return (
    <LevelTable level="runtime">
      {runtime.environments.length === 0 ? (
        <NoScanDataState producer={RUNTIME.producer} what={RUNTIME.findings} hint={NO_ENVIRONMENT_HINT} />
      ) : (
        <LevelDataTable
          tableId={TABLE.SECURITY_FINDINGS_RUNTIME.id}
          rows={rows}
          columns={columns}
          sectionRef={sectionRef}
          rowProps={(row) => ({ id: row.id === arrivalRow ? arrivalRowId : undefined })}
          renderExpanded={(row) => <ExpandedRow codebase={codebase} row={row} />}
          getRowName={runtimeTableRowName}
        />
      )}
    </LevelTable>
  );
}
