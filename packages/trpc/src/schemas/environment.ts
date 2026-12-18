import { stageQualityGateTypeEnum, stageTriggerTypeEnum, z } from "@my-project/shared";
import { collectionInputShape, collectionSchema } from "../utils/collection/index.js";
import { deploymentRefShape } from "./deployment.js";
import { nullableTextSchema as text, statusMessageSchema, statusSchema } from "./nullableText.js";

const oneOf = (values: readonly string[]) => `One of: ${values.map((value) => `\`${value}\``).join(", ")}.`;

export const environmentQualityGateSchema = z.object({
  type: z.string().describe(oneOf(stageQualityGateTypeEnum.options)),
  name: z.string(),
  autotestProject: text.describe("The Project of the autotests. Null for a gate with no autotests."),
  autotestBranch: text.describe("The Git branch name of the autotest Project. Null for a gate with no autotests."),
});

export const environmentObjectSchema = z.object({
  name: z.string().describe("The Environment name in the Deployment."),
  deployment: z.string(),
  order: z.number().int().describe("The place of the Environment in the Deployment."),
  cluster: text.describe("The target cluster of the deploy. `in-cluster`: the cluster of the platform."),
  namespace: text.describe("The target namespace of the deploy, not the namespace of the Deployment."),
  triggerType: text.describe(oneOf(stageTriggerTypeEnum.options)),
  deployPipeline: text.describe("The Pipeline of a deploy run. Null when the Pipeline cannot be determined."),
  cleanPipeline: text.describe(
    "The Pipeline of a clean run. Null when the Environment has no clean run, or as for `deployPipeline`."
  ),
  qualityGates: z.array(environmentQualityGateSchema),
  status: statusSchema,
  message: statusMessageSchema,
  available: z.boolean().describe("False until the platform has set up the Environment."),
  portalUrl: text.describe(
    "Link to the Environment page. Null when the Portal has no cluster name or no page for the Environment."
  ),
});

export type EnvironmentObject = z.infer<typeof environmentObjectSchema>;

export const environmentListInputSchema = z.object({ ...deploymentRefShape, ...collectionInputShape }).strict();

export const environmentListSchema = collectionSchema(environmentObjectSchema);

export type EnvironmentList = z.infer<typeof environmentListSchema>;

export const environmentGetInputSchema = z
  .object({
    ...deploymentRefShape,
    environment: z
      .string()
      .min(1)
      .max(253)
      .describe(
        "The Environment name in the Deployment. Two Environments with this name: the answer is the one with a " +
          "Portal page, else the first of the list."
      ),
  })
  .strict();

const argoValues = (values: readonly string[]) =>
  `Values that Argo CD writes: ${values.map((value) => `\`${value}\``).join(", ")}.`;

const environmentProjectOperationSchema = z.object({
  phase: text.describe(
    `\`phase\` of the Argo CD operation, as Argo CD reports it. ${argoValues(["Running", "Succeeded", "Failed", "Error", "Terminating"])}`
  ),
  message: text,
  startedAt: text,
  finishedAt: text.describe("Null while the operation runs."),
});

const environmentProjectConditionSchema = z.object({
  type: z.string().describe("The Argo CD condition type, for example `ComparisonError`."),
  message: z.string(),
  lastTransitionTime: text,
});

const environmentProjectVersionSourceSchema = z
  .object({
    branch: z.string().optional().describe("The Git branch name of the Branch that the Project is built from."),
    environment: z
      .string()
      .optional()
      .describe("The name of the previous Environment, whose Stable versions the Project takes."),
  })
  .describe(
    "Where the Environment takes the Versions of the Project: exactly one field is present. " +
      "Null when the source cannot be determined."
  )
  .nullable();

const environmentProjectSchema = z.object({
  project: z.string(),
  deployed: z
    .boolean()
    .describe("False when the Project has no Argo CD application, or the application names no version."),
  deployedVersion: text.describe("The Version that Argo CD is told to run. Null when `deployed` is false."),
  health: text.describe(
    `\`status.health.status\` of the Argo CD application, as Argo CD reports it. ${argoValues(["Healthy", "Progressing", "Degraded", "Suspended", "Missing", "Unknown"])}`
  ),
  sync: text.describe(
    `\`status.sync.status\` of the Argo CD application, as Argo CD reports it. ${argoValues(["Synced", "OutOfSync", "Unknown"])}`
  ),
  customValues: z.boolean().describe("True when the Argo CD application has more than one source."),
  imageDigest: text.describe(
    "The digest in `status.summary.images` for the image of the Project. Null when Argo CD reports none."
  ),
  versionSource: environmentProjectVersionSourceSchema,
  latestVersion: text.describe("The newest Version of the Version source. Null when the source has none."),
  stableVersion: text.describe("The newest Version that this Environment promoted. Null when it promoted none."),
  operation: environmentProjectOperationSchema
    .nullable()
    .describe("The last Argo CD operation. Null when Argo CD ran none."),
  conditions: z.array(environmentProjectConditionSchema),
  ingressUrls: z
    .array(z.string())
    .describe("The external URLs that Argo CD reports. No URL of an HTTPRoute that a Gateway serves."),
  argocdUrl: text.describe(
    "Link to the Argo CD page of the application. Null with no application, no Argo CD QuickLink, or a QuickLink with no usable URL."
  ),
  deployedAt: text.describe("The finish time of the last Argo CD operation."),
});

export type EnvironmentProject = z.infer<typeof environmentProjectSchema>;

export const environmentProjectListSchema = z.object({
  items: z.array(environmentProjectSchema).describe("One row for each Project of the Deployment, by name."),
});

export type EnvironmentProjectList = z.infer<typeof environmentProjectListSchema>;
