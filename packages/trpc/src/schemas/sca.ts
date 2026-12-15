import { z } from "@my-project/shared";
import {
  parseSeverityCsv,
  SCA_FINDINGS_MAX,
  SCA_SEVERITIES,
  SCA_UPSTREAM_MAX_PAGES,
  SCA_UPSTREAM_PAGE_SIZE,
} from "../utils/sca/index.js";
import { tektonInputSchemas } from "./tektonInput.js";

/** Dependency-Track sends more fields than these: the object passes them through. */
export const scaMetricsSchema = z
  .object({
    critical: z.number().int().optional(),
    high: z.number().int().optional(),
    medium: z.number().int().optional(),
    low: z.number().int().optional(),
    unassigned: z.number().int().optional(),
    vulnerabilities: z.number().int().optional(),
    components: z.number().int().optional(),
    vulnerableComponents: z.number().int().optional(),
  })
  .passthrough()
  .describe("Vulnerability counts of a Dependency-Track project.");

/** Dependency-Track sends more fields than these: the object passes them through. */
export const scaProjectSchema = z
  .object({
    uuid: z.string(),
    name: z.string().describe("The name of the Project."),
    version: z.string().describe("The Git branch name of the Branch."),
    classifier: z.string().optional(),
    active: z.boolean().optional(),
    isLatest: z.boolean().optional(),
    lastBomImport: z.number().int().optional().describe("Unix time in milliseconds."),
    lastBomImportFormat: z.string().optional(),
    lastVulnerabilityAnalysis: z.number().int().optional().describe("Unix time in milliseconds."),
    riskScore: z.number().optional(),
    metrics: scaMetricsSchema.optional(),
  })
  .passthrough();

export type ScaProject = z.infer<typeof scaProjectSchema>;

export const SCA_LIST_PAGE_SIZE_DEFAULT = 25;
export const SCA_LIST_PAGE_SIZE_MAX = 100;

const scaPageFields = {
  pageNumber: z.number().int().min(1).default(1).describe("The page, counted from 1. Default 1."),
  pageSize: z
    .number()
    .int()
    .min(1)
    .default(SCA_LIST_PAGE_SIZE_DEFAULT)
    .describe(
      `The items of a page. Default ${SCA_LIST_PAGE_SIZE_DEFAULT}. A value above ${SCA_LIST_PAGE_SIZE_MAX} is lowered to ${SCA_LIST_PAGE_SIZE_MAX}.`
    ),
};

export const scaProjectListInputSchema = z
  .object({
    ...scaPageFields,
    searchTerm: z.string().optional().describe("A part of the project name."),
    onlyRoot: z.boolean().default(true).describe("Skip child projects. Default true."),
    excludeInactive: z.boolean().default(true).describe("Skip inactive projects. Default true."),
  })
  .strict();

export const scaProjectListSchema = z.object({
  items: z.array(scaProjectSchema),
  totalCount: z.number().int().describe("The projects of all pages."),
});

export type ScaProjectList = z.infer<typeof scaProjectListSchema>;

/** The path parts of the routes under `/v1/projects/{project}/branches/{branch}/sca`. */
const scaBranchPath = {
  project: tektonInputSchemas.k8sSubdomainName,
  branch: tektonInputSchemas.gitBranchName.describe("The Git branch name. Send each slash as `%2F`."),
};

export const scaSummaryInputSchema = z.object(scaBranchPath).strict();

export const scaSummarySchema = z.object({
  status: z.enum(["OK", "NONE"]).describe("`NONE`: Dependency-Track has no project for the Branch."),
  project: scaProjectSchema.optional().describe("Absent with the status `NONE`."),
  metrics: scaMetricsSchema
    .optional()
    .describe("The latest snapshot of the project metrics. Absent with the status `NONE`, or with no snapshot."),
});

export type ScaSummary = z.infer<typeof scaSummarySchema>;

/** The parsed value is a set; a list of only commas gives `undefined`, no filter. */
const scaSeverityCsvSchema = z.string().transform((value, ctx) => {
  const severities = parseSeverityCsv(value);
  if (severities === "invalid") {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Must be a comma-separated list of ${SCA_SEVERITIES.join("|")}`,
    });
    return z.NEVER;
  }
  return severities;
});

export const scaComponentsInputSchema = z
  .object({
    ...scaBranchPath,
    ...scaPageFields,
    onlyOutdated: z.boolean().describe("Only components with a newer version available.").optional(),
    onlyDirect: z.boolean().describe("Only direct dependencies.").optional(),
    severity: scaSeverityCsvSchema
      .describe(
        `Comma-separated severities, case-insensitive: ${SCA_SEVERITIES.join(", ")}. ` +
          "Filters all components of the project before paging. " +
          `The Portal reads at most ${SCA_UPSTREAM_MAX_PAGES} pages of ${SCA_UPSTREAM_PAGE_SIZE} components from Dependency-Track for it ` +
          "and sets `truncated` when more are left."
      )
      .optional(),
  })
  .strict();

/** Dependency-Track sends more fields than these: the object passes them through. */
export const scaComponentSchema = z
  .object({
    uuid: z.string(),
    name: z.string(),
    version: z.string(),
    group: z.string().optional(),
    classifier: z.string().optional(),
    scope: z.string().optional(),
    isInternal: z.boolean().optional(),
    license: z.string().optional(),
    licenseExpression: z.string().optional(),
    resolvedLicense: z.object({ licenseId: z.string(), name: z.string() }).passthrough().optional(),
    repositoryMeta: z.object({ latestVersion: z.string().optional() }).passthrough().optional(),
    lastInheritedRiskScore: z.number().optional(),
    purl: z.string().optional(),
    metrics: scaMetricsSchema.optional(),
  })
  .passthrough();

export const scaComponentsSchema = z.object({
  status: z.enum(["OK", "NONE"]).describe("`NONE`: Dependency-Track has no project for the Branch."),
  items: z.array(scaComponentSchema),
  totalCount: z.number().int().describe("The components of all pages, after the filters."),
  truncated: z.boolean().describe("The severity scan stopped at its page limit: more components are left upstream."),
});

export type ScaComponents = z.infer<typeof scaComponentsSchema>;

export const scaFindingsInputSchema = z
  .object({
    ...scaBranchPath,
    suppressed: z.boolean().describe("Include the suppressed findings when true.").optional(),
    source: z.string().describe("Only findings of this vulnerability source, for example `NVD`.").optional(),
    severity: scaSeverityCsvSchema
      .describe(
        `Comma-separated severities, case-insensitive: ${SCA_SEVERITIES.join(", ")}. ` +
          `Applied before the ${SCA_FINDINGS_MAX} findings limit.`
      )
      .optional(),
  })
  .strict();

/** Dependency-Track sends more fields than these: the object passes them through. */
export const scaFindingSchema = z
  .object({
    component: z
      .object({
        uuid: z.string(),
        name: z.string(),
        version: z.string().optional(),
        group: z.string().optional(),
        latestVersion: z.string().optional(),
      })
      .passthrough(),
    vulnerability: z
      .object({
        vulnId: z.string(),
        source: z.string(),
        severity: z.enum(SCA_SEVERITIES),
        severityRank: z.number().optional(),
        cvssV2BaseScore: z.number().optional(),
        cvssV3BaseScore: z.number().optional(),
        cwes: z.array(z.object({ cweId: z.number(), name: z.string() }).passthrough()).optional(),
        aliases: z.array(z.object({ source: z.string(), vulnId: z.string() }).passthrough()).optional(),
        epssScore: z.number().optional(),
        epssPercentile: z.number().optional(),
      })
      .passthrough(),
    analysis: z.object({ state: z.string(), isSuppressed: z.boolean() }).passthrough(),
    attribution: z
      .object({
        analyzerIdentity: z.string().optional(),
        attributedOn: z.number().int().optional().describe("Unix time in milliseconds."),
        alternateIdentifier: z.string().optional(),
        referenceUrl: z.string().optional(),
      })
      .passthrough()
      .optional(),
    matrix: z.string().optional(),
  })
  .passthrough();

export const scaFindingsSchema = z.object({
  status: z.enum(["OK", "NONE"]).describe("`NONE`: Dependency-Track has no project for the Branch."),
  items: z.array(scaFindingSchema).describe("Most severe first, then by component name and vulnerability id."),
  truncated: z.boolean().describe(`More findings matched than the ${SCA_FINDINGS_MAX} returned.`),
});

export type ScaFindings = z.infer<typeof scaFindingsSchema>;
