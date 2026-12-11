import type { z } from "zod";
import type {
  codebaseBranchFindingsInputSchema,
  codebaseBranchFindingsSchema,
  codebaseFindingsInputSchema,
  codebaseFindingsSchema,
  codebaseLevelSchema,
  codebaseScanRefSchema,
  codebaseScanSchema,
  codebaseSecurityLineSchema,
  environmentApplicationSchema,
  environmentContainerSchema,
  environmentRuntimeSchema,
  environmentSummaryInputSchema,
  environmentSummarySchema,
  exposedSecretsInputSchema,
  exposedSecretsSummaryInputSchema,
  findingPlaceSchema,
  findingsScopeInputSchema,
  findingsScopeNamespaceSchema,
  findingsScopeSchema,
  findingsSummaryPartSchema,
  findingsSummarySchema,
  namespacePlaceSchema,
  overviewCodebaseSchema,
  overviewNamespaceSchema,
  overviewScanSchema,
  pipelineEnvironmentRuntimeSchema,
  pipelineEnvironmentsInputSchema,
  pipelineEnvironmentsSchema,
  platformFindingSchema,
  platformFindingsListSchema,
  runtimeContainerRefSchema,
  runtimeContainerSchema,
  runtimeEnvironmentSchema,
  runtimeLevelSchema,
  scanFindingSchema,
  scanFindingsInputSchema,
  scanFindingsSchema,
  scanRefSchema,
  securityLineLevelsSchema,
  securityOverviewCodebasesInputSchema,
  securityOverviewCodebasesSchema,
  securityOverviewInputSchema,
  securityOverviewSchema,
  stageRefSchema,
  vulnerabilitiesInputSchema,
  vulnerabilitiesSummaryInputSchema,
} from "./schemas.js";

export type CodebaseFindingsInput = z.input<typeof codebaseFindingsInputSchema>;

/** The identity of a code or image scan. */
export type CodebaseScanRef = z.infer<typeof codebaseScanRefSchema>;

export type RuntimeContainerRef = z.infer<typeof runtimeContainerRefSchema>;

/** The identity of any scan `getScanFindings` can read. */
export type ScanRef = z.infer<typeof scanRefSchema>;

export type CodebaseScan = z.infer<typeof codebaseScanSchema>;

export type CodebaseLevel = z.infer<typeof codebaseLevelSchema>;

export type RuntimeContainer = z.infer<typeof runtimeContainerSchema>;

export type RuntimeEnvironment = z.infer<typeof runtimeEnvironmentSchema>;

export type RuntimeLevel = z.infer<typeof runtimeLevelSchema>;

export type CodebaseFindings = z.infer<typeof codebaseFindingsSchema>;

export type CodebaseBranchFindingsInput = z.input<typeof codebaseBranchFindingsInputSchema>;

export type CodebaseBranchFindings = z.infer<typeof codebaseBranchFindingsSchema>;

export type CodebaseSecurityLine = z.infer<typeof codebaseSecurityLineSchema>;

export type SecurityLineLevels = z.infer<typeof securityLineLevelsSchema>;

export type SecurityLineEnvironment = SecurityLineLevels["runtime"]["environments"][number];

export type SecurityLineContainer = SecurityLineEnvironment["containers"][number];

export type ScanFindingsInput = z.input<typeof scanFindingsInputSchema>;

/** The input of `getScanFindings` after its defaults are applied. */
export type ScanFindingsRequest = z.infer<typeof scanFindingsInputSchema>;

export type ScanFinding = z.infer<typeof scanFindingSchema>;

export type ScanFindings = z.infer<typeof scanFindingsSchema>;

export type FindingsScopeInput = z.input<typeof findingsScopeInputSchema>;

export type FindingsScope = z.infer<typeof findingsScopeSchema>;

export type FindingsScopeNamespace = z.infer<typeof findingsScopeNamespaceSchema>;

export type StageRef = z.infer<typeof stageRefSchema>;

export type VulnerabilitiesInput = z.input<typeof vulnerabilitiesInputSchema>;

/** The input of `getVulnerabilities` after its defaults are applied. */
export type VulnerabilitiesRequest = z.infer<typeof vulnerabilitiesInputSchema>;

export type VulnerabilitiesSummaryInput = z.input<typeof vulnerabilitiesSummaryInputSchema>;

/** The input of `getVulnerabilitiesSummary` after its defaults are applied. */
export type VulnerabilitiesSummaryRequest = z.infer<typeof vulnerabilitiesSummaryInputSchema>;

export type FindingsSummaryPart = z.infer<typeof findingsSummaryPartSchema>;

export type FindingsSummary = z.infer<typeof findingsSummarySchema>;

export type FindingPlace = z.infer<typeof findingPlaceSchema>;

export type PlatformFinding = z.infer<typeof platformFindingSchema>;

export type ExposedSecretsInput = z.input<typeof exposedSecretsInputSchema>;

/** The input of `getExposedSecrets` after its defaults are applied. */
export type ExposedSecretsRequest = z.infer<typeof exposedSecretsInputSchema>;

export type ExposedSecretsSummaryInput = z.input<typeof exposedSecretsSummaryInputSchema>;

/** The input of `getExposedSecretsSummary` after its defaults are applied. */
export type ExposedSecretsSummaryRequest = z.infer<typeof exposedSecretsSummaryInputSchema>;

/** One page of a platform list: the vulnerabilities or the exposed secrets. */
export type PlatformFindingsList = z.infer<typeof platformFindingsListSchema>;

export type SecurityOverviewInput = z.input<typeof securityOverviewInputSchema>;

/** The input of `getSecurityOverview` after its defaults are applied. */
export type SecurityOverviewRequest = z.infer<typeof securityOverviewInputSchema>;

export type SecurityOverview = z.infer<typeof securityOverviewSchema>;

export type OverviewNamespace = z.infer<typeof overviewNamespaceSchema>;

export type SecurityOverviewCodebasesInput = z.input<typeof securityOverviewCodebasesInputSchema>;

/** The input of `getSecurityOverviewCodebases` after its defaults are applied. */
export type SecurityOverviewCodebasesRequest = z.infer<typeof securityOverviewCodebasesInputSchema>;

export type SecurityOverviewCodebases = z.infer<typeof securityOverviewCodebasesSchema>;

export type OverviewCodebase = z.infer<typeof overviewCodebaseSchema>;

export type OverviewScan = z.infer<typeof overviewScanSchema>;

export type EnvironmentSummaryInput = z.infer<typeof environmentSummaryInputSchema>;

export type NamespacePlace = z.infer<typeof namespacePlaceSchema>;

export type EnvironmentSummary = z.infer<typeof environmentSummarySchema>;

export type EnvironmentSummaryData = Extract<EnvironmentSummary, { state: "data" }>;

export type EnvironmentRuntime = z.infer<typeof environmentRuntimeSchema>;

export type EnvironmentApplication = z.infer<typeof environmentApplicationSchema>;

export type EnvironmentContainer = z.infer<typeof environmentContainerSchema>;

export type RunningEnvironmentContainer = Extract<EnvironmentContainer, { state: "running" }>;

export type PipelineEnvironmentsInput = z.infer<typeof pipelineEnvironmentsInputSchema>;

export type PipelineEnvironmentRuntime = z.infer<typeof pipelineEnvironmentRuntimeSchema>;

export type PipelineEnvironments = z.infer<typeof pipelineEnvironmentsSchema>;
