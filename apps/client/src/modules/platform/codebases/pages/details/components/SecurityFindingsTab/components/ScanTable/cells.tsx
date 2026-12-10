import type { CodebaseScanLevel } from "@my-project/shared";
import { NO_VALUE } from "@/modules/platform/security/components/defectdojo/constants";
import { OwnImageBadge } from "@/modules/platform/security/components/defectdojo/OwnImageBadge";
import { scanRowName } from "../../levels";
import { AttentionFigures, FindingsBar, RowStateChip, TargetName } from "../LevelCells";
import { NO_SCAN_SUBJECT, scanRowFacts, type ScanTableRow } from "./rows";

export function ScanName({ row }: { row: ScanTableRow }) {
  if (row.kind !== "scan") return NO_VALUE;
  const { scan, named } = row;
  return (
    <TargetName
      name={scanRowName(scan)}
      mark={scan.ref.level === "image" && <OwnImageBadge ownImage={scan.ownImage} />}
      detail={named ? scan.ref.scanner : null}
    />
  );
}

export function ScanFindingsCell({ row, level, max }: { row: ScanTableRow; level: CodebaseScanLevel; max: number }) {
  if (row.kind !== "scan") return <RowStateChip state="noScanData" level={level} subject={NO_SCAN_SUBJECT} />;
  const { caption, link } = scanRowFacts(row.scan, row.named);
  return <FindingsBar level={level} counts={row.scan.counts} max={max} caption={caption} link={link} />;
}

export function ScanFigures({ row }: { row: ScanTableRow }) {
  if (row.kind !== "scan") return <AttentionFigures counts={null} label="Critical and High: no scan data" />;
  const { caption, link } = scanRowFacts(row.scan, row.named);
  return <AttentionFigures counts={row.scan.counts} label={`Critical and High of ${caption}`} link={link} />;
}
