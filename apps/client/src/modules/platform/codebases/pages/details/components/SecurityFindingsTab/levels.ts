import {
  isSecretScanType,
  scanLevelVerdict,
  totalOf,
  type CodebaseFindings,
  type CodebaseScan,
  type DefectDojoLevel,
  type SeverityCounts,
} from "@my-project/shared";
import { RUNTIME_REPORT_KIND_LABELS } from "@/modules/platform/security/components/defectdojo/constants";
import { DEFAULT_BRANCH_UNKNOWN } from "@/modules/platform/security/components/defectdojo/copy";
import {
  projectRuntimeStatus,
  type ProjectRuntimeStatus,
} from "@/modules/platform/security/components/defectdojo/SecurityStatus/projectRuntime";
import { toSecurityStatus } from "@/modules/platform/security/components/defectdojo/SecurityStatus/toSecurityStatus";

export type FindingsData = Extract<CodebaseFindings, { state: "data" }>;

/** The verdict of one level card: the status value, what it covers, and the tooltip lines of a Runtime verdict. */
export type LevelVerdict = ProjectRuntimeStatus;

/**
 * The verdict of each level of the default branch and of the running containers: Code from its vulnerabilities scan
 * and its secrets scan, Image from its most severe scan, Runtime from the most severe container of every Environment.
 */
export function levelVerdicts({ levels }: Pick<FindingsData, "levels">): Record<DefectDojoLevel, LevelVerdict> {
  return {
    code: { value: toSecurityStatus(scanLevelVerdict(levels.code.scans, "code")), covers: "default branch" },
    image: {
      value: toSecurityStatus(scanLevelVerdict(levels.image.scans, "image")),
      covers: "most severe scan · default branch",
    },
    runtime: projectRuntimeStatus(levels.runtime.environments),
  };
}

/** The image scans that share their image with another scan of the same branch: only their rows name the scanner. */
export function scansSharingImage(scans: readonly CodebaseScan[]): ReadonlySet<CodebaseScan> {
  const keyOf = (scan: CodebaseScan) => JSON.stringify([scan.ref.branch, scan.ref.image]);
  const perImage = new Map<string, number>();
  const images = scans.filter((scan) => scan.ref.level === "image");
  for (const scan of images) {
    perImage.set(keyOf(scan), (perImage.get(keyOf(scan)) ?? 0) + 1);
  }
  return new Set(images.filter((scan) => (perImage.get(keyOf(scan)) ?? 0) > 1));
}

/** What a scan row is called: its report kind at Code ("Vulnerabilities", "Exposed secrets"), its image at Image. */
export function scanRowName(scan: CodebaseScan): string {
  if (scan.ref.level === "image") return scan.ref.image ?? scan.ref.scanner;
  return RUNTIME_REPORT_KIND_LABELS[isSecretScanType(scan.ref.scanner) ? "exposedsecretreport" : "vulnerabilityreport"];
}

/** The section width under which a level table leaves out the Last upload column, and the Image tag column. */
export const UPLOADED_FROM_PX = 1000;
export const TAG_FROM_PX = 860;

export interface ShownColumns {
  tag: boolean;
  uploaded: boolean;
}

/**
 * The optional columns a level table shows at the width of its section: the image tag from `TAG_FROM_PX`, the last
 * upload from `UPLOADED_FROM_PX`. An unmeasured section (0) shows both.
 */
export function shownColumns(sectionWidth: number): ShownColumns {
  if (sectionWidth <= 0) return { tag: true, uploaded: true };
  return { tag: sectionWidth >= TAG_FROM_PX, uploaded: sectionWidth >= UPLOADED_FROM_PX };
}

/** The end of the heading of the Code and Image tables. */
export function defaultBranchText(defaultBranch: string | null): string {
  return defaultBranch === null ? DEFAULT_BRANCH_UNKNOWN : `Default branch ${defaultBranch}`;
}

/** The largest total of active findings among the counts of a table's rows: the scale of their bars; 0 for none. */
export function largestTotal(counts: readonly (Readonly<SeverityCounts> | null | undefined)[]): number {
  return Math.max(0, ...counts.flatMap((row) => (row ? [totalOf(row)] : [])));
}
