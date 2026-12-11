import { scanRefKey, type CodebaseScan } from "@my-project/shared";
import { levelCaption } from "@/modules/platform/security/components/defectdojo/copy";
import type { ChipLinkTarget } from "@/modules/platform/security/components/shared/chipLink";
import type { BranchPage } from "../../hooks/useCodebaseBranchFindings";
import { scanRowName, scansSharingImage } from "../../levels";
import { defectDojoTarget } from "../../utils";

/** What a branch row without a scan of the level has no scan data of. */
export const NO_SCAN_SUBJECT = "this branch";

export type ScanTableRow =
  | { kind: "scan"; id: string; scan: CodebaseScan; named: boolean }
  /** A branch with no scan of the level; `null`: the default branch is unknown. */
  | { kind: "noScanData"; id: string; branch: string | null };

/**
 * The rows of a Code or Image table: the scans of the default branch, then those of every branch of the loaded pages;
 * a branch without a scan of the level is one "No scan data" row. `named`: two scans of one image on one branch, which
 * only their scanners tell apart. A branch that a page repeats, or the default branch on a page, adds no row: a page is
 * cut from the list of branches when it is read, and the list can change between two pages.
 */
export function scanTableRows(
  defaultBranch: string | null,
  defaultScans: readonly CodebaseScan[],
  pages: readonly BranchPage[] = []
): ScanTableRow[] {
  const listed = new Set(defaultBranch === null ? [] : [defaultBranch]);
  const branches: BranchPage["branches"] = [];
  for (const entry of pages.flatMap((page) => page.branches)) {
    if (!listed.has(entry.branch)) {
      listed.add(entry.branch);
      branches.push(entry);
    }
  }
  const named = scansSharingImage([...defaultScans, ...branches.flatMap(({ scans }) => scans)]);
  const scanRow = (scan: CodebaseScan): ScanTableRow => ({
    kind: "scan",
    id: scanRefKey(scan.ref),
    scan,
    named: named.has(scan),
  });
  const noScanRow = (branch: string | null): ScanTableRow => ({
    kind: "noScanData",
    id: JSON.stringify([branch]),
    branch,
  });

  return [
    ...(defaultScans.length > 0 ? defaultScans.map(scanRow) : [noScanRow(defaultBranch)]),
    ...branches.flatMap(({ branch, scans }) => (scans.length > 0 ? scans.map(scanRow) : [noScanRow(branch)])),
  ];
}

/** "Image · registry/app · branch main": what a row is, the start of the names of its bar and its chips. */
export function scanRowCaption(scan: CodebaseScan, named: boolean): string {
  const { level, scanner, branch } = scan.ref;
  return levelCaption(level, scanRowName(scan), ...(named ? [scanner] : []), `branch ${branch}`);
}

/** "registry/app on branch main": what the DefectDojo links of a row open, and the title of what it expands to. */
export function scanRowTarget(scan: CodebaseScan, named: boolean): string {
  const { level, scanner, branch } = scan.ref;
  const name = level === "code" ? `Code ${scanRowName(scan).toLowerCase()}` : scanRowName(scan);
  return named ? `${name}, ${scanner}, on branch ${branch}` : `${name} on branch ${branch}`;
}

export function scanTableRowName(row: ScanTableRow): string {
  if (row.kind === "scan") return scanRowTarget(row.scan, row.named);
  return row.branch === null ? "default branch" : `branch ${row.branch}`;
}

/** The caption of a scan row, and the link of its figures and of its Clean chip: the DefectDojo test of the scan. */
export function scanRowFacts(scan: CodebaseScan, named: boolean): { caption: string; link: ChipLinkTarget } {
  return { caption: scanRowCaption(scan, named), link: defectDojoTarget(scan.testUrl, scanRowTarget(scan, named)) };
}
