import type { DefectDojoLevel, StageRef } from "@my-project/shared";
import { pluralNoun } from "@/core/utils/format/plural";
import { LEVEL_META } from "./constants";
import { environmentLabel } from "./utils";

export function formatNoScanSentence({
  producer,
  findings,
  subject,
}: {
  producer: string;
  findings: string;
  subject: string;
}): string {
  return `The ${producer} has not reported ${findings} for ${subject}.`;
}

/** The "No scan data" sentence of a level. `subject` is the noun phrase after "for": "this project", "this Environment". */
export function noScanSentence(level: DefectDojoLevel, subject: string): string {
  const { producer, findings } = LEVEL_META[level];
  return formatNoScanSentence({ producer, findings, subject });
}

/**
 * The caption of a verdict, the start of its accessible name: "Runtime · all containers of this Environment". `parts`
 * follow the level word, joined with middle dots.
 */
export function levelCaption(level: DefectDojoLevel, ...parts: readonly string[]): string {
  return [LEVEL_META[level].label, ...parts].join(" · ");
}

/** An Environment in the copy of its own runtime findings: the "No scan data" sentence, link names and captions. */
export const ENVIRONMENT_SUBJECT = "this Environment";

/** One project in the copy of its own findings: the "No scan data" sentence. */
export const PROJECT_SUBJECT = "this project";

/** What a link to a project's "Security Findings" tab opens, the end of its accessible name. */
export function projectFindingsLabel(project: string, environment?: StageRef | null): string {
  return environment
    ? `security findings of ${project} in ${environmentLabel(environment)}`
    : `security findings of ${project}`;
}

/** What the runtime verdict of an Environment covers, the start of the names of its links. */
export const ENVIRONMENT_CAPTION = levelCaption("runtime", `all containers of ${ENVIRONMENT_SUBJECT}`);

/** Shown where `defaultBranch` is `null`: no CodebaseBranch has it, or the Codebase cannot be read. */
export const DEFAULT_BRANCH_UNKNOWN = "Default branch unknown";

/** The tooltip of the "Not running" chip, which already says that no container runs. */
export const NOT_RUNNING_TOOLTIP = "Findings of stopped containers are not counted.";

/** The Not running state in words, for a surface that prints a sentence in place of the chip. */
export const NOT_RUNNING_SENTENCE = `No container is running. ${NOT_RUNNING_TOOLTIP}`;

/** The words of exposed secrets after their figure: `plus` where the list was cut at the read limit ("500+"). */
export function secretsWords(count: number, truncated = false): { plus: string; noun: string } {
  return { plus: truncated ? "+" : "", noun: pluralNoun(count, "secret") };
}

/** "1 secret", "2 secrets", "500+ secrets" where the list was cut at the read limit. */
export function secretsLabel(count: number, truncated = false): string {
  const { plus, noun } = secretsWords(count, truncated);
  return `${count}${plus} ${noun}`;
}
