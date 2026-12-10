import {
  ATTENTION_SEVERITIES,
  hasActiveFindings,
  type PipelineEnvironmentRuntime,
  type SeverityCounts,
} from "@my-project/shared";
import { STATUS_WORDS } from "@/modules/platform/security/components/defectdojo/constants";
import { ENVIRONMENT_CAPTION } from "@/modules/platform/security/components/defectdojo/copy";
import { statusVisibleText } from "@/modules/platform/security/components/defectdojo/SecurityStatus/statusCopy";
import type {
  DataStatusValue,
  SecurityStatusValue,
} from "@/modules/platform/security/components/defectdojo/SecurityStatus/types";
import { uploadDate } from "@/modules/platform/security/components/defectdojo/utils";
import { chipLinkName } from "@/modules/platform/security/components/shared/chipLink";
import { describeCounts } from "@/modules/platform/security/components/shared/counts";
import { secretsFigure, type SecretsFigure } from "./exposedSecrets";

type StateStatus = Extract<SecurityStatusValue, { state: "noScanData" | "notRunning" | "clean" }>;

/** `counts` is never null here: a data runtime always carries its five vulnerability counts. */
export type EnvironmentStatus = StateStatus | (DataStatusValue & { counts: Readonly<SeverityCounts> });

/** The figures of a card: a bar only where a count is above 0; C, H and the key always, a zero as muted text. */
export interface FiguresBlock {
  kind: "figures";
  /** `null`: all five counts are 0, so there is no bar. */
  bar: Readonly<SeverityCounts> | null;
  /** Critical and High are printed, a zero as muted text; the other three only in the bar. */
  counts: Readonly<SeverityCounts>;
  secrets: SecretsFigure;
}

export interface StateBlock {
  kind: "state";
  status: StateStatus;
  date: string | null;
}

export type EnvironmentBlock = FiguresBlock | StateBlock;

export function blockOf(status: EnvironmentStatus): EnvironmentBlock {
  if (status.state !== "data") {
    return { kind: "state", status, date: status.state === "clean" ? uploadDate(status.lastUpload) : null };
  }
  return {
    kind: "figures",
    bar: hasActiveFindings(status.counts) ? status.counts : null,
    counts: status.counts,
    secrets: secretsFigure(status),
  };
}

/**
 * The name of the block's link: what the card prints ("C 3 H 4 2", the key icon has no text), every count in words,
 * then the scope. A state is named by the text of its chip.
 */
export function blockName(block: EnvironmentBlock, stage: string): string {
  const linkLabel = `${stage}: ${ENVIRONMENT_CAPTION}`;
  if (block.kind === "state") {
    const { status, date } = block;
    const visible = status.state === "clean" ? statusVisibleText(status, date) : STATUS_WORDS[status.state];
    return chipLinkName({ visible, linkLabel });
  }

  const { counts, secrets } = block;
  const figures = ATTENTION_SEVERITIES.map((severity) => `${severity.charAt(0)} ${counts[severity]}`);
  return chipLinkName({
    visible: [...figures, secrets.text].join(" "),
    expanded: `${describeCounts(counts)}, ${secrets.name}`,
    linkLabel,
  });
}

/** The status of an Environment of the answer; `undefined`: a Stage that the answer lacks. */
export function runtimeValue(runtime: PipelineEnvironmentRuntime | undefined): EnvironmentStatus {
  switch (runtime?.state) {
    case undefined:
    case "noScanData":
      return { state: "noScanData" };
    case "notRunning":
      return { state: "notRunning" };
    case "clean":
      return { state: "clean", lastUpload: runtime.lastUpload };
    case "data":
      return {
        state: "data",
        counts: runtime.vulnerabilities,
        // Without an exposed-secrets scan the zeros of `secrets` mean no scan data.
        secrets: runtime.secretsScanned ? runtime.secrets : null,
        secretsTruncated: runtime.secretsTruncated,
        lastUpload: runtime.lastUpload,
      };
  }
}
