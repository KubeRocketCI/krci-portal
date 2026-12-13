import { stageQualityGateTypeEnum, stageTriggerTypeEnum } from "@my-project/shared";
import { z } from "zod";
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
