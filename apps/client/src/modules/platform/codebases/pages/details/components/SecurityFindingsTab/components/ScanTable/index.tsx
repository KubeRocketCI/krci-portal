import React from "react";
import type { CodebaseFindingsInput, CodebaseScanLevel } from "@my-project/shared";
import { TABLE } from "@/k8s/constants/tables";
import { LEVEL_META } from "@/modules/platform/security/components/defectdojo/constants";
import { noScanSentence } from "@/modules/platform/security/components/defectdojo/copy";
import { useCodebaseBranchFindings } from "../../hooks/useCodebaseBranchFindings";
import { useShownColumns } from "../../hooks/useShownColumns";
import { defaultBranchText, largestTotal, type FindingsData } from "../../levels";
import type { SecurityFindingsFocus } from "../../types";
import { LevelDataTable } from "../LevelDataTable";
import { LevelTable } from "../LevelTable";
import { OtherBranches } from "../OtherBranches";
import { ScanDetails } from "../ScanDetails";
import { useColumns } from "./hooks/useColumns";
import { NO_SCAN_SUBJECT, scanTableRowName, scanTableRows } from "./rows";

const TABLE_IDS = { code: TABLE.SECURITY_FINDINGS_CODE.id, image: TABLE.SECURITY_FINDINGS_IMAGE.id } as const;

export interface ScanTableProps {
  level: CodebaseScanLevel;
  codebase: CodebaseFindingsInput;
  findings: FindingsData;
  focus: SecurityFindingsFocus | null;
}

/**
 * The scans of a level, of the default branch first; the other branches join the table from their disclosure. A row
 * opens the findings of its scan, an own-image row also the comparison with the running containers.
 */
export function ScanTable({ level, codebase, findings, focus }: ScanTableProps) {
  const { defaultBranch, otherBranches, levels } = findings;
  const [othersOpen, setOthersOpen] = React.useState(false);
  const branchesQuery = useCodebaseBranchFindings({ ...codebase, level }, otherBranches, othersOpen);
  const [sectionRef, shown] = useShownColumns();
  const sectionId = React.useId();

  const branchPages = othersOpen && otherBranches.length > 0 ? branchesQuery.data?.pages : undefined;
  const rows = React.useMemo(
    () => scanTableRows(defaultBranch, levels[level].scans, branchPages),
    [defaultBranch, levels, level, branchPages]
  );
  const max = largestTotal(rows.map((row) => (row.kind === "scan" ? row.scan.counts : null)));
  const columns = useColumns({ level, shown, max });

  return (
    <LevelTable level={level} aside={defaultBranchText(defaultBranch)}>
      <LevelDataTable
        tableId={TABLE_IDS[level]}
        rows={rows}
        columns={columns}
        sectionRef={sectionRef}
        sectionId={sectionId}
        getRowName={scanTableRowName}
        renderExpanded={(row) =>
          row.kind === "scan" ? (
            <ScanDetails codebase={codebase} scan={row.scan} named={row.named} runtime={levels.runtime} focus={focus} />
          ) : (
            <p className="text-muted-foreground text-sm">{noScanSentence(level, NO_SCAN_SUBJECT)}</p>
          )
        }
      />
      {otherBranches.length > 0 && (
        <OtherBranches
          levelLabel={LEVEL_META[level].label}
          count={otherBranches.length}
          open={othersOpen}
          onOpenChange={setOthersOpen}
          branchesQuery={branchesQuery}
          controls={sectionId}
        />
      )}
    </LevelTable>
  );
}
