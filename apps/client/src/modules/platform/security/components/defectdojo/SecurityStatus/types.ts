import type { DefectDojoLevel, SeverityCounts, VerdictKind } from "@my-project/shared";

/** The verdict of one target, as the status element draws it. */
export type SecurityStatusValue =
  | { state: "loading" }
  | { state: "notConfigured" }
  | { state: "unreachable" }
  | { state: "loadFailed"; message?: string }
  | { state: "noScanData" }
  | { state: "notRunning" }
  | { state: "clean"; lastUpload?: string | null }
  | {
      state: "data";
      /** The vulnerability counts; `null`: no vulnerability report while exposed secrets exist. */
      counts: Readonly<SeverityCounts> | null;
      /**
       * The exposed secrets by severity. `null`: the level has the kind but no scan. Left out: the level has no
       * exposed-secrets kind, or the answer carries only `secretsTotal`.
       */
      secrets?: Readonly<SeverityCounts> | null;
      /** Only where the answer has no severity for secrets: the tooltip line reads "Exposed secrets: N". */
      secretsTotal?: number;
      /** More exposed secrets than the read limit: the chip reads "N+ secrets". */
      secretsTruncated?: boolean;
      lastUpload?: string | null;
    };

export type DataStatusValue = Extract<SecurityStatusValue, { state: "data" }>;

/** A line of a security tooltip. The counts lines start with the icon of their kind. */
export interface TipLine {
  kind: VerdictKind | "plain";
  text: string;
}

export interface StatusTooltipOptions {
  /** The level and the subject of the "No scan data" sentence: `noScanSentence(level, subject)`. */
  level: DefectDojoLevel;
  subject: string;
  /** The page prints the date beside the chip or in the row, so the tooltip does not. */
  showDate?: boolean;
  /** One fact only the surface knows ("Not running: 2"), after the grammar's own lines. */
  extraLines?: readonly [TipLine];
  /** Ends the line of a kind: "in demo / dev", where the two parts of a verdict sit in different Environments. */
  whereByKind?: Partial<Record<VerdictKind, string>>;
}
