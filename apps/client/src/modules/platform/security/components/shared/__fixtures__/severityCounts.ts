import { NO_FINDING_COUNTS, type SeverityCounts } from "@my-project/shared";
import { LABEL_FLOOR_PX } from "../StackedProgressBar/layout";

/** Counts with a zero for every severity that is not in `found`. */
export const severityCounts = (found: Partial<SeverityCounts>): SeverityCounts => ({ ...NO_FINDING_COUNTS, ...found });

/** The Runtime findings of the testbed's Environment demo / dev, and its exposed secrets. */
export const TESTBED_COUNTS: SeverityCounts = { Critical: 3, High: 4, Medium: 4, Low: 1, Info: 21 };
export const TESTBED_SECRETS: SeverityCounts = { Critical: 1, High: 1, Medium: 0, Low: 0, Info: 0 };

/** An Environment with thousands of findings: Critical is a sliver of 4,800, High above a thousand. */
export const HIGH_VOLUME_COUNTS: SeverityCounts = { Critical: 212, High: 1604, Medium: 1388, Low: 702, Info: 894 };
export const HIGH_VOLUME_SECRETS: SeverityCounts = { Critical: 0, High: 3, Medium: 5, Low: 2, Info: 0 };

/**
 * Tall labelled bars of `HIGH_VOLUME_COUNTS` and the width of their Critical block: its share is under the label floor at the
 * two narrow widths and over it at the wide one.
 */
export const HIGH_VOLUME_BAR_WIDTHS = [
  { width: 603, critical: LABEL_FLOOR_PX },
  { width: 709, critical: LABEL_FLOOR_PX },
  { width: 1029, critical: 45 },
] as const;
