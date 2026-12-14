import { z } from "../../zod.js";
import { k8sResourceNameSchema } from "../k8s/common/schema.js";
import {
  CODEBASE_SCAN_LEVELS,
  DEFECTDOJO_FINDING_STATES,
  DEFECTDOJO_LEVEL_SCAN_TYPES,
  DEFECTDOJO_SEVERITIES,
  DEFECTDOJO_MAX_PAGE_SIZE,
  DEFECTDOJO_SCAN_TYPES,
  FINDING_SEARCH_MAX_LENGTH,
  PLATFORM_LIST_DEFAULT_PAGE_SIZE,
  RUNTIME_FINDING_STATES,
  RUNTIME_REPORT_KINDS,
  RUNTIME_STATES,
  SCAN_FINDINGS_DEFAULT_PAGE_SIZE,
  SCAN_FINDINGS_MAX_PAGE,
  type SeverityCounts,
} from "./constants.js";

export const defectDojoSeveritySchema = z.enum(DEFECTDOJO_SEVERITIES);

const pagingFields = (defaultPageSize: number) => ({
  page: z.number().int().min(0).max(SCAN_FINDINGS_MAX_PAGE).default(0),
  pageSize: z.number().int().min(1).max(DEFECTDOJO_MAX_PAGE_SIZE).default(defaultPageSize),
});

const count = z.number().int().nonnegative();

/** Findings by severity. */
export const findingSeverityCountsSchema = z.object({
  Critical: count,
  High: count,
  Medium: count,
  Low: count,
  Info: count,
}) satisfies z.ZodType<SeverityCounts>;

/** The codebase whose findings are read. The server derives every DefectDojo lookup from it. */
export const codebaseFindingsInputSchema = z.object({
  namespace: k8sResourceNameSchema,
  name: k8sResourceNameSchema,
});

export const codebaseScanLevelSchema = z.enum(CODEBASE_SCAN_LEVELS);

/** Typed identity of one scan: the server resolves its DefectDojo test from it. Sent back as received. */
export const codebaseScanRefSchema = z.object({
  level: codebaseScanLevelSchema,
  branch: z.string().min(1).max(255),
  scanner: z.string().min(1).max(100),
  /** The scanned image of an image scan; `null` for a code scan. */
  image: z.string().min(1).max(500).nullable(),
});

/**
 * Typed identity of one report of a workload container in an Environment. The server resolves its test.
 * Strict: a tag or a DefectDojo id sent along is an error.
 */
export const runtimeContainerRefSchema = z
  .object({
    level: z.literal("runtime"),
    /** `spec.cdPipeline` of the Stage. */
    cdPipeline: k8sResourceNameSchema,
    /** `spec.name` of the Stage. */
    stage: k8sResourceNameSchema,
    /** Value of the test tag `k8s-workload`, sent back as received. */
    workload: z.string().min(1).max(255),
    /** Value of the test tag `k8s-container`, sent back as received. */
    container: z.string().min(1).max(255),
    reportKind: z.enum(RUNTIME_REPORT_KINDS),
  })
  .strict();

export const scanRefSchema = z.discriminatedUnion("level", [codebaseScanRefSchema, runtimeContainerRefSchema]);

export const codebaseScanSchema = z.object({
  ref: codebaseScanRefSchema,
  /** The image is built from the codebase, not one of the third-party images of its chart. */
  ownImage: z.boolean(),
  /** Image tag that was scanned. Empty when the scanner reports none. */
  version: z.string(),
  /** Last upload of the scan. */
  date: z.string(),
  /** Active findings of this scan. Never added to the counts of another scan. */
  counts: findingSeverityCountsSchema,
  /** Findings that are not active: mitigated, false positive, out of scope, risk accepted. */
  triaged: count,
  testUrl: z.string(),
  productUrl: z.string(),
});

export const codebaseLevelSchema = z.object({
  /** `noScanData`: no scan of the level. `clean`: scans without an active finding. */
  state: z.enum(["noScanData", "clean", "data"]),
  /** Scans of the default branch at the level: the own image before third-party images. */
  scans: z.array(codebaseScanSchema),
  /** Last upload of the level's scans. `null` without scans. */
  lastUpload: z.string().nullable(),
});

const runtimeVulnerabilitiesSchema = z.object({
  /** Active findings of the VulnerabilityReport test, by severity. */
  counts: findingSeverityCountsSchema,
  triaged: count,
  testUrl: z.string(),
});

const runtimeSecretsSchema = z.object({
  /** Active findings of the ExposedSecretReport test by severity. Never added to the vulnerabilities. */
  counts: findingSeverityCountsSchema,
  active: count,
  triaged: count,
  testUrl: z.string(),
});

const runtimeContainerBase = z.object({
  workload: z.string(),
  container: z.string(),
  /** Value of the test tag `oci-image`. */
  image: z.string().nullable(),
  ownImage: z.boolean(),
  productUrl: z.string(),
});

const runningContainerSchema = runtimeContainerBase.extend({
  state: z.literal("running"),
  /** The running image tag. Empty when the scanner reports none. */
  version: z.string(),
  /** Last upload of the container's open tests. */
  date: z.string(),
  /** `null`: no open VulnerabilityReport test. */
  vulnerabilities: runtimeVulnerabilitiesSchema.nullable(),
  /** `null`: no open ExposedSecretReport test. */
  secrets: runtimeSecretsSchema.nullable(),
});

/** Every test of the container is closed: no counts, tag or date. */
const notRunningContainerSchema = runtimeContainerBase.extend({ state: z.literal("notRunning") });

export const runtimeContainerSchema = z.discriminatedUnion("state", [
  runningContainerSchema,
  notRunningContainerSchema,
]);

export const runtimeEnvironmentSchema = z.object({
  cdPipeline: z.string(),
  stage: z.string(),
  clusterName: z.string(),
  namespace: z.string(),
  /** Empty: no runtime test of the Environment. */
  containers: z.array(runtimeContainerSchema),
});

export const runtimeLevelSchema = z.object({
  /** `noScanData` also without an Environment. */
  state: z.enum(RUNTIME_STATES),
  environments: z.array(runtimeEnvironmentSchema),
  /** Latest `date` of a running container. `null` without one. */
  lastUpload: z.string().nullable(),
});

export const codebaseFindingsSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("notConfigured") }),
  z.object({ state: z.literal("unreachable") }),
  z.object({
    state: z.literal("data"),
    /** `spec.defaultBranch` of the Codebase, as written; `null`: no CodebaseBranch has it, so Code and Image have no scan. */
    defaultBranch: z.string().nullable(),
    /**
     * Names of the CodebaseBranches other than the default one, sorted; their scans come from
     * `getCodebaseBranchFindings`.
     */
    otherBranches: z.array(z.string()),
    /** Code and Image hold the scans of the default branch only. */
    levels: z.object({ code: codebaseLevelSchema, image: codebaseLevelSchema, runtime: runtimeLevelSchema }),
  }),
]);

/** One page of the other branches of a codebase at a level. Strict: a branch or a page size sent along is an error. */
export const codebaseBranchFindingsInputSchema = codebaseFindingsInputSchema
  .extend({
    level: codebaseScanLevelSchema,
    page: z.number().int().min(0).max(SCAN_FINDINGS_MAX_PAGE),
  })
  .strict();

export const codebaseBranchFindingsSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("notConfigured") }),
  z.object({ state: z.literal("unreachable") }),
  z.object({
    state: z.literal("data"),
    /** The branches of the page, by name, each with its scans of the level; none for a branch without one. */
    branches: z.array(z.object({ branch: z.string(), scans: z.array(codebaseScanSchema) })),
    hasMore: z.boolean(),
  }),
]);

export const scanFindingsInputSchema = codebaseFindingsInputSchema.extend({
  scan: scanRefSchema,
  severity: defectDojoSeveritySchema.optional(),
  /** Also list the mitigated, false positive, out of scope and risk accepted findings. */
  showTriaged: z.boolean().default(false),
  ...pagingFields(SCAN_FINDINGS_DEFAULT_PAGE_SIZE),
});

/** A finding with the fields the tab shows. */
export const scanFindingSchema = z.object({
  title: z.string(),
  severity: defectDojoSeveritySchema,
  active: z.boolean(),
  mitigated: z.boolean(),
  falsePositive: z.boolean(),
  outOfScope: z.boolean(),
  riskAccepted: z.boolean(),
  underReview: z.boolean(),
  date: z.string().nullable(),
  componentName: z.string().nullable(),
  componentVersion: z.string().nullable(),
  vulnerabilityIds: z.array(z.string()),
  filePath: z.string().nullable(),
  line: z.number().int().nullable(),
  /** `null`: the scanner does not say. */
  fixAvailable: z.boolean().nullable(),
  /** Only where the scanner fills it. */
  fixVersion: z.string().nullable(),
  url: z.string(),
});

export const scanFindingsSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("notConfigured") }),
  z.object({ state: z.literal("unreachable") }),
  z.object({ state: z.literal("noScanData") }),
  z.object({
    state: z.literal("data"),
    /** Findings of the whole filter, not of this page. */
    total: count,
    findings: z.array(scanFindingSchema),
  }),
]);

/** The installation namespace: the namespace of its Stages, Applications and Codebases. */
export const findingsScopeInputSchema = z.object({ namespace: k8sResourceNameSchema });

/** A Stage, by its CDPipeline and its `spec.name`. */
export const stageRefSchema = z.object({ cdPipeline: z.string(), stage: z.string() });

const securityLineScanSchema = codebaseScanSchema.pick({ ref: true, date: true, counts: true });

const securityLineReportSchema = z.object({ counts: findingSeverityCountsSchema });

const securityLineContainerSchema = z.discriminatedUnion("state", [
  runningContainerSchema
    .pick({ state: true, workload: true, container: true, date: true })
    .extend({ vulnerabilities: securityLineReportSchema.nullable(), secrets: securityLineReportSchema.nullable() }),
  notRunningContainerSchema.pick({ state: true, workload: true, container: true }),
]);

const securityLineEnvironmentSchema = runtimeEnvironmentSchema
  .pick({ cdPipeline: true, stage: true })
  .extend({ containers: z.array(securityLineContainerSchema) });

/**
 * The levels of `codebaseFindingsSchema` reduced to what the verdict of each level reads: parsing the tab's levels with
 * this schema drops every other key and keeps the order and the values.
 */
export const securityLineLevelsSchema = z.object({
  code: z.object({ scans: z.array(securityLineScanSchema) }),
  image: z.object({ scans: z.array(securityLineScanSchema) }),
  runtime: z.object({ environments: z.array(securityLineEnvironmentSchema) }),
});

/**
 * The security line of a codebase: the facts its level verdicts are computed from, as on the "Security Findings" tab.
 * Code and Image: the scans of the default branch, a scan whose counts DefectDojo has no data for left out. Runtime:
 * every Environment the codebase is deployed to, also one without a container; a report whose counts DefectDojo has no
 * data for is `null`. Any failed read makes the whole answer unreachable or not configured: no partial data.
 *
 * A count is of the active findings of one test, read by `countActive` of the reader the tab shares
 * (`codebaseFindings/` in the trpc package): one request per scan and per open container report. The input is the
 * tab's, `codebaseFindingsInputSchema`: the codebase alone.
 */
export const codebaseSecurityLineSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("notConfigured") }),
  z.object({ state: z.literal("unreachable") }),
  z.object({ state: z.literal("data"), levels: securityLineLevelsSchema }),
]);

/** A namespace of a Stage or of a namespace product. */
export const findingsScopeNamespaceSchema = z.object({
  cluster: z.string(),
  namespace: z.string(),
  /** The Stage that deploys to this cluster and namespace. */
  environment: stageRefSchema.nullable(),
});

const findingsScopeDataSchema = z.object({
  state: z.literal("data"),
  /** The clusters a list without `clusters` covers: the Stage clusters, or every cluster without a Stage. */
  defaultClusters: z.array(z.string()),
  /** The clusters of the installation's Stages. Empty without a Stage. */
  stageClusters: z.array(z.string()),
  /** Every cluster of a Stage or of a namespace product. */
  clusters: z.array(z.string()),
  /** Every namespace of a Stage or of a namespace product, by cluster. */
  namespaces: z.array(findingsScopeNamespaceSchema),
});

export const findingsScopeSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("notConfigured") }),
  z.object({ state: z.literal("unreachable") }),
  findingsScopeDataSchema,
]);

/** A value of the test tag `k8s-cluster`: a tag holds no space and no comma. */
export const clusterNameSchema = z
  .string()
  .min(1)
  .max(253)
  .regex(/^[^\s,]+$/);

/** The clusters a Runtime list is scoped to. */
export const findingClustersSchema = z.array(clusterNameSchema).min(1).max(50);

/** A part of a finding title, matched case-insensitively. At Runtime and Image the title holds the vulnerability id and the component name; at Code it is a rule id. */
export const findingSearchSchema = z.string().trim().min(1).max(FINDING_SEARCH_MAX_LENGTH);

const scopeFilters = {
  namespace: k8sResourceNameSchema,
};

const listFilters = {
  severity: defectDojoSeveritySchema.optional(),
  ...pagingFields(PLATFORM_LIST_DEFAULT_PAGE_SIZE),
};

const runtimeScope = {
  /** Left out: the clusters of the installation's Stages, or every cluster without a Stage. */
  clusters: findingClustersSchema.optional(),
  /** One namespace, in each of the clusters. */
  workloadNamespace: k8sResourceNameSchema.optional(),
  state: z.enum(RUNTIME_FINDING_STATES).default("active"),
};

const ciScope = {
  codebase: k8sResourceNameSchema.optional(),
  state: z.enum(DEFECTDOJO_FINDING_STATES).default("active"),
};

const vulnerabilityFilters = {
  search: findingSearchSchema.optional(),
};

export const defectDojoScanTypeSchema = z.enum(DEFECTDOJO_SCAN_TYPES);

/** The scan types an Image list can be narrowed to: one scan of the image. */
export const imageScannerSchema = z.enum(DEFECTDOJO_LEVEL_SCAN_TYPES.image);

const runtimeScopeArm = z.object({ level: z.literal("runtime"), ...scopeFilters, ...runtimeScope }).strict();
const ciScopeArm = z.object({ level: codebaseScanLevelSchema, ...scopeFilters, ...ciScope }).strict();
/** The Code arm of `ciScopeArm`, which spans Code and Image. */
const codeScopeArm = ciScopeArm.extend({ level: z.literal("code") });

/**
 * The scope of a vulnerabilities list, and nothing a person narrows it with. The tiles over the list count this scope,
 * so a severity, a search text, a scanner or a page asks no new count: they are an error here. The list input extends
 * these arms, so the scope of the two cannot differ.
 */
export const vulnerabilitiesSummaryInputSchema = z.discriminatedUnion("level", [runtimeScopeArm, ciScopeArm]);

/** One page of the vulnerability findings of the platform. A tag or a DefectDojo id sent along is an error. */
export const vulnerabilitiesInputSchema = z.discriminatedUnion("level", [
  runtimeScopeArm.extend({ ...listFilters, ...vulnerabilityFilters }),
  codeScopeArm.extend({ ...listFilters, ...vulnerabilityFilters }),
  ciScopeArm.extend({
    level: z.literal("image"),
    /** Left out: the findings of both scans. */
    scanner: imageScannerSchema.optional(),
    ...listFilters,
    ...vulnerabilityFilters,
  }),
]);

/** One page of the secret findings of the platform, in the code or in running containers. */
export const exposedSecretsInputSchema = z.discriminatedUnion("level", [
  runtimeScopeArm.extend(listFilters),
  codeScopeArm.extend(listFilters),
]);

const newestOnlyFilter = {
  /**
   * Reads only the newest open test of the scope, no finding count. The part says `clean` when an open test
   * exists, `notRunning` when only closed ones do and `noScanData` when there is none; it is the date of a list that has
   * no row, not a verdict that no finding exists.
   */
  newestOnly: z.boolean().optional(),
};

/**
 * The scope of a secrets list, and nothing a person narrows it with, so a tile press asks nothing again. The list input
 * extends the same arms, so the scope of the two cannot differ.
 */
export const exposedSecretsSummaryInputSchema = z.discriminatedUnion("level", [
  runtimeScopeArm.extend(newestOnlyFilter),
  codeScopeArm.extend(newestOnlyFilter),
]);

export const findingPlaceSchema = z.discriminatedUnion("level", [
  z.object({
    level: z.literal("runtime"),
    cluster: z.string(),
    namespace: z.string(),
    /** Values of the test tags `k8s-workload` and `k8s-container`. */
    workload: z.string().nullable(),
    container: z.string().nullable(),
    /** Value of the test tag `oci-image`. */
    image: z.string().nullable(),
    /** The running image tag. Empty when the scanner reports none. */
    version: z.string(),
    environment: stageRefSchema.nullable(),
    /** The codebase that the Argo CD Application named by the test tag `app` deploys. */
    codebase: z.string().nullable(),
  }),
  z.object({
    level: codebaseScanLevelSchema,
    codebase: z.string(),
    branch: z.string(),
    /** The scanned image of an image scan; `null` for a code scan. */
    image: z.string().nullable(),
    /** The scanned image tag. Empty when the scanner reports none. */
    version: z.string(),
  }),
]);

/**
 * A finding of a platform list, with where it was found. `place` and `scanType` are `null` when its test is missing
 * from the page; `place` also when the test lacks the tags that name the place.
 */
export const platformFindingSchema = scanFindingSchema.extend({
  place: findingPlaceSchema.nullable(),
  scanType: defectDojoScanTypeSchema.nullable(),
});

export const platformFindingsListSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("notConfigured") }),
  z.object({ state: z.literal("unreachable") }),
  z.object({ state: z.literal("noScanData") }),
  z.object({
    state: z.literal("data"),
    /**
     * Findings of the whole filter, not of this page. A triaged Runtime list counts the findings of open tests among
     * the `TRIAGED_RUNTIME_SCAN_LIMIT` most severe.
     */
    total: count,
    findings: z.array(platformFindingSchema),
    /** A triaged Runtime list holds more findings than `TRIAGED_RUNTIME_SCAN_LIMIT`: these are its most severe. */
    truncated: z.boolean(),
  }),
]);

/** The findings of one scan type in the scope of a vulnerabilities or a secrets list. */
export const findingsSummaryPartSchema = z.object({
  scanType: defectDojoScanTypeSchema,
  state: z.enum(RUNTIME_STATES),
  /** Zeros unless `state` is `data`. */
  counts: findingSeverityCountsSchema,
  total: count,
  /** The upload date of the newest open test of a `clean` part; `null` for every other state. */
  lastUpload: z.string().nullable(),
  /**
   * A triaged Runtime scope holds more findings than `TRIAGED_RUNTIME_SCAN_LIMIT`: `counts` and `total` are those of
   * its most severe findings.
   */
  truncated: z.boolean(),
});

/** The counts a tile row shows: one part per scan type of the level, never added to each other. */
export const findingsSummarySchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("notConfigured") }),
  z.object({ state: z.literal("unreachable") }),
  z.object({ state: z.literal("data"), parts: z.array(findingsSummaryPartSchema) }),
]);

/** The Runtime part of the Security overview: the installation namespace, and the state the counts hold. */
export const securityOverviewInputSchema = z
  .object({ namespace: k8sResourceNameSchema, state: runtimeScope.state })
  .strict();

/** The Code and Image part of the Security overview. A fixed finding of a CI scan is mitigated: Mitigated is a state. */
export const securityOverviewCodebasesInputSchema = z
  .object({ namespace: k8sResourceNameSchema, state: ciScope.state })
  .strict();

/** The findings of a namespace product, the exposed secrets apart: its DefectDojo count holds both. */
export const namespaceProductCountsSchema = z.object({
  url: z.string(),
  /** Findings of the state, the exposed secrets left out. */
  vulnerabilities: findingSeverityCountsSchema,
  secrets: findingSeverityCountsSchema,
});

/**
 * An exposed-secrets scan exists for the namespace: an open ExposedSecretReport test. `false`: none was read, so the
 * zero counts of `secrets` mean no scan data and not that no secret was found.
 */
const secretsScanned = z.boolean();

/**
 * A namespace product of the overview: its counts, and what its runtime tests say. A product with no runtime test has
 * `lastUpload` null and `notRunning` false: no scan data.
 */
export const overviewNamespaceProductSchema = namespaceProductCountsSchema.extend({
  /** The newest update of its open runtime tests; `null` when none is open. */
  lastUpload: z.string().nullable(),
  /** It has runtime tests and every one is closed. */
  notRunning: z.boolean(),
  secretsScanned,
});

/** A namespace option of the scope, with the counts of its namespace product. */
export const overviewNamespaceSchema = findingsScopeNamespaceSchema.extend({
  /** The namespace product carries the tenant tag of the installation namespace. */
  managed: z.boolean(),
  /** `null`: DefectDojo holds no namespace product for it, as for a Stage the security operator does not cover. */
  product: overviewNamespaceProductSchema.nullable(),
});

export const securityOverviewSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("notConfigured") }),
  z.object({ state: z.literal("unreachable") }),
  z.object({ state: z.literal("noScanData") }),
  findingsScopeDataSchema.extend({
    /** In the order of `compareOverviewNamespaces`. */
    namespaces: z.array(overviewNamespaceSchema),
    /** More exposed secrets than `TRIAGED_RUNTIME_SCAN_LIMIT`: the ones not read count as vulnerabilities. */
    secretsTruncated: z.boolean(),
  }),
]);

/** A Code or Image scan of the overview: the newest test of its codebase, branch, scanner and image. */
export const overviewScanSchema = z.object({
  ref: codebaseScanRefSchema,
  /** `null`: the caller may not list the CodebaseImageStreams, so whose image it is is not known. */
  ownImage: z.boolean().nullable(),
  version: z.string(),
  date: z.string(),
  testUrl: z.string(),
  counts: findingSeverityCountsSchema,
});

/** A project of the overview: a codebase tag of the tenant's CI tests, or a Codebase the caller can read. */
export const overviewCodebaseSchema = z.object({
  /** Value of the test tag `app.edp.epam.com/codebase`, or the name of the Codebase. */
  codebase: z.string(),
  /** The caller can read a Codebase of that name in the installation namespace: `defaultBranch` is not `null`. */
  known: z.boolean(),
  /**
   * `spec.defaultBranch` of the Codebase, which the project is judged by; `null`: the caller cannot read the Codebase.
   * Its scans are read only when a CodebaseBranch has that name, or when the caller may not list the CodebaseBranches.
   */
  defaultBranch: z.string().nullable(),
  /** The newest scans of the default branch, counted; empty: no scan data, or none read without a default branch. */
  scans: z.array(overviewScanSchema),
});

export const securityOverviewCodebasesSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("notConfigured") }),
  z.object({ state: z.literal("unreachable") }),
  /** No project: the tenant has no CI test and the caller can read no Codebase. */
  z.object({ state: z.literal("noScanData") }),
  z.object({
    state: z.literal("data"),
    /** Every project, by name. */
    codebases: z.array(overviewCodebaseSchema),
  }),
]);

/** The Stage of an Environment as the route of the Stage page names it. The server reads every tag from the Stage. */
export const environmentSummaryInputSchema = z
  .object({ namespace: k8sResourceNameSchema, cdPipeline: k8sResourceNameSchema, stage: k8sResourceNameSchema })
  .strict();

const environmentContainerBase = runtimeContainerBase.pick({ workload: true, container: true, image: true });

/** A workload container of an Environment with the active findings of its open tests. */
export const environmentContainerSchema = z.discriminatedUnion("state", [
  environmentContainerBase.extend({
    state: z.literal("running"),
    /** Last upload of the container's open tests. */
    date: z.string(),
    /** `null`: no open VulnerabilityReport test. */
    vulnerabilities: findingSeverityCountsSchema.nullable(),
    /** Active findings of the open ExposedSecretReport test by severity; `null`: no such test. Never added to the vulnerabilities. */
    secrets: findingSeverityCountsSchema.nullable(),
  }),
  /** Every test of the container is closed: no counts. */
  environmentContainerBase.extend({ state: z.literal("notRunning") }),
]);

/** The workloads of one codebase in the Environment: those of its Application, the first by name. */
export const environmentApplicationSchema = z.object({
  /** The Application label `app.edp.epam.com/app-name`. */
  codebase: z.string(),
  state: z.enum(RUNTIME_STATES),
  /** Last upload of the Application's running containers; `null`: none runs. */
  lastUpload: z.string().nullable(),
  containers: z.array(environmentContainerSchema),
});

/** The namespace product of an Environment. */
export const environmentRuntimeSchema = z.discriminatedUnion("state", [
  /** Every runtime test of the namespace is closed. */
  z.object({ state: z.literal("notRunning"), url: z.string() }),
  z.object({ state: z.literal("clean"), url: z.string(), lastUpload: z.string(), secretsScanned }),
  namespaceProductCountsSchema.extend({
    state: z.literal("data"),
    secretsScanned,
    /** More exposed secrets than `TRIAGED_RUNTIME_SCAN_LIMIT`: the ones not read count as vulnerabilities. */
    secretsTruncated: z.boolean(),
    /** Last upload of an open runtime test of the namespace. */
    lastUpload: z.string(),
  }),
]);

/** The pair a platform list filters by: a namespace and its cluster in the case of the `k8s-cluster` tag. */
export const namespacePlaceSchema = z.object({ cluster: z.string(), namespace: z.string() });

export const environmentSummarySchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("notConfigured") }),
  z.object({ state: z.literal("unreachable") }),
  /** No runtime test of the namespace: the security operator has not reported it. */
  z.object({ state: z.literal("noScanData") }),
  z.object({
    state: z.literal("data"),
    /** Where the Stage runs. */
    place: namespacePlaceSchema,
    runtime: environmentRuntimeSchema,
    containers: z.object({
      /** Running workload containers of the namespace. */
      scanned: count,
      /** Running containers whose `app` tag names no Application with a codebase label. `null`: Applications not listed. */
      withoutCodebase: count.nullable(),
      notRunning: count,
    }),
    /** One per codebase of the Stage's Applications, by codebase. `null`: no access, or the type is not served. */
    applications: z.array(environmentApplicationSchema).nullable(),
  }),
]);

/** The CDPipeline as the route of its page names it. The server reads its Stages and every tag. */
export const pipelineEnvironmentsInputSchema = environmentSummaryInputSchema.omit({ stage: true });

/** The namespace product of one Environment of a CDPipeline, counted as on its Stage page. */
export const pipelineEnvironmentRuntimeSchema = z.discriminatedUnion("state", [
  /** No runtime test of the namespace: the security operator has not reported it. */
  z.object({ state: z.literal("noScanData") }),
  ...environmentRuntimeSchema.options,
]);

export const pipelineEnvironmentsSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("notConfigured") }),
  z.object({ state: z.literal("unreachable") }),
  z.object({
    state: z.literal("data"),
    /** In the order of the Environments; `stage` is the Stage's `spec.name`. */
    environments: z.array(z.object({ stage: z.string(), runtime: pipelineEnvironmentRuntimeSchema })),
  }),
]);
