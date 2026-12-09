import {
  ATTENTION_SEVERITIES,
  totalOf,
  type CodebaseScanLevel,
  type DefectDojoFindingState,
  type DefectDojoLevel,
  type DefectDojoScanType,
  type SeverityCounts,
} from "@my-project/shared";
import { capitalizeFirstLetter } from "@/core/utils/format/capitalizeFirstLetter";
import { formatCount } from "@/core/utils/format/count";
import { plural } from "@/core/utils/format/plural";
import { FINDING_STATE_LABELS, LEVEL_META } from "@/modules/platform/security/components/defectdojo/constants";
import { levelCaption, secretsWords } from "@/modules/platform/security/components/defectdojo/copy";
import { isSecretScanType } from "./model";

export const LEVEL_NOUN = {
  code: "project",
  image: "project",
  runtime: "namespace",
} as const satisfies Record<DefectDojoLevel, string>;

type EntityNoun = (typeof LEVEL_NOUN)[DefectDojoLevel];

/** What a level block covers; said once, in the block header. */
const SCOPE: Record<EntityNoun, string> = {
  project: "default branch of each project",
  namespace: "all containers of each namespace",
};

const scopeOf = (level: DefectDojoLevel) => SCOPE[LEVEL_NOUN[level]];

export const blockName = (level: DefectDojoLevel) => levelCaption(level, scopeOf(level));

/** The one tool with attention rows joins the caption of the header. */
export const headerCaption = (level: DefectDojoLevel, tool?: DefectDojoScanType) =>
  tool ? `${tool} · ${scopeOf(level)}` : scopeOf(level);

export const subGroupName = (level: CodebaseScanLevel, tool: DefectDojoScanType) =>
  levelCaption(level, tool, scopeOf(level));

export const verdictBarName = (level: DefectDojoLevel) => levelCaption(level, `${entities(level)} by verdict`);

const entities = (level: DefectDojoLevel) => `${LEVEL_NOUN[level]}s`;

export const listName = (level: DefectDojoLevel) =>
  `${capitalizeFirstLetter(entities(level))} that need attention, ${LEVEL_META[level].label}`;

/** What follows K in the sentence of a block. */
export const attentionRest = (attention: number, total: number, level: DefectDojoLevel) =>
  `of ${plural(total, LEVEL_NOUN[level])} ${attention === 1 ? "needs" : "need"} attention`;

const VERDICT_RULES: Record<EntityNoun, string> = {
  project: "Each project is judged by its most severe scan on the default branch, never by a sum.",
  namespace:
    "Each namespace is judged by the more severe of its vulnerabilities and its exposed secrets, never by a sum.",
};

/** The tooltip of the sentence: how a verdict is taken. */
export const verdictRule = (level: DefectDojoLevel) => VERDICT_RULES[LEVEL_NOUN[level]];

export const noScanFigure = (count: number, level: DefectDojoLevel) =>
  `${plural(count, LEVEL_NOUN[level])} with no scan data`;

export const notRunningFigure = (count: number) => `${count} not running`;

/** A plus where the list of secrets was cut at the read limit. */
export function exposedSecretsFigure(count: number, truncated: boolean): string {
  const { plus, noun } = secretsWords(count, truncated);
  return `${formatCount(count)}${plus} exposed ${noun}`;
}

/** The tooltip of the Clean figure of a block with no attention row. */
export const cleanFigureTooltip = (date: string | null) =>
  date ? `No active findings. Last upload ${date}.` : "No active findings.";

/** No number: the tab lists every entity of the level. */
export const allLinkText = (level: DefectDojoLevel) => `All ${entities(level)}`;

export const noMatchText = (level: DefectDojoLevel) => `No ${LEVEL_NOUN[level]} matches the filters.`;

/** The subject of the No scan data sentence of a block. */
export const noScanSubject = (level: DefectDojoLevel) => `the ${entities(level)} in view`;

/** The subject of the No scan data sentence of one project. */
export const PROJECT_SUBJECT = "this project";

/** The name of each part, and of the page, in its "cannot be loaded" alert. */
export const PART_NAME = {
  runtime: LEVEL_META.runtime.findings,
  codebases: "Code and Image findings",
  page: "Security findings",
} as const;

export const triagedStateNote = (state: Exclude<DefectDojoFindingState, "active">) =>
  `Verdicts and attention cover active findings only. The counts below show ${FINDING_STATE_LABELS[state].toLowerCase()} findings.`;

/** The Namespaces tab under a triaged state that Runtime findings have: the end of the sentence is the link. */
export const RUNTIME_TRIAGED_NOTE = {
  START: "Runtime findings in this state are listed in",
  LINK: "Vulnerabilities",
} as const;

export const DEFAULT_BRANCH_UNKNOWN = "Default branch unknown";

/** The second line of a namespace row that is no Environment and is not managed. */
export const NO_ENVIRONMENT = "No Environment";

/** What the chips of a project row print: "Critical 1, High 2", or "1 secret" under an exposed-secrets tool. */
export function rowFigures(tool: DefectDojoScanType, counts: Readonly<SeverityCounts>): string {
  if (isSecretScanType(tool)) return plural(totalOf(counts), "secret");
  return ATTENTION_SEVERITIES.filter((severity) => counts[severity] > 0)
    .map((severity) => `${severity} ${counts[severity]}`)
    .join(", ");
}

/** The accessible name of a project row holds what the row prints, in its order: the name, the image, the chips. */
export function projectRowName(project: string, figures: string, branch: string, image?: string | null): string {
  const subject = image ? `${project} ${image}` : project;
  return `${subject}: ${figures} on ${branch}`;
}

/** The column says the level, so the name carries no scanner. */
export const defectDojoScanLabel = (level: CodebaseScanLevel, project: string) =>
  `DefectDojo: ${LEVEL_META[level].label} scan of ${project}`;

export const vulnerabilitiesLinkLabel = (entity: string) => `vulnerabilities of ${entity}`;

export const exposedSecretsLinkLabel = (entity: string) => `exposed secrets of ${entity}`;
