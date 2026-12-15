import { z } from "@my-project/shared";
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

export const scaProjectListInputSchema = z
  .object({
    pageNumber: z.number().int().min(1).default(1).describe("The page, counted from 1. Default 1."),
    pageSize: z
      .number()
      .int()
      .min(1)
      .default(SCA_LIST_PAGE_SIZE_DEFAULT)
      .describe(
        `The items of a page. Default ${SCA_LIST_PAGE_SIZE_DEFAULT}. A value above ${SCA_LIST_PAGE_SIZE_MAX} is lowered to ${SCA_LIST_PAGE_SIZE_MAX}.`
      ),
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

export const scaSummaryInputSchema = z
  .object({
    project: tektonInputSchemas.k8sSubdomainName,
    branch: tektonInputSchemas.gitBranchName.describe("The Git branch name. Send each slash as `%2F`."),
  })
  .strict();

export const scaSummarySchema = z.object({
  status: z.enum(["OK", "NONE"]).describe("`NONE`: Dependency-Track has no project for the Branch."),
  project: scaProjectSchema.optional().describe("Absent with the status `NONE`."),
  metrics: scaMetricsSchema
    .optional()
    .describe("The latest snapshot of the project metrics. Absent with the status `NONE`, or with no snapshot."),
});

export type ScaSummary = z.infer<typeof scaSummarySchema>;
