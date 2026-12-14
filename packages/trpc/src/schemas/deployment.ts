import { z } from "@my-project/shared";
import { collectionInputShape, collectionSchema } from "../utils/collection/index.js";
import { nullableTextSchema as text, statusMessageSchema, statusSchema } from "./nullableText.js";
import { optionalNamespaceSchema } from "./pipelineRunNamespace.js";
import { tektonInputSchemas } from "./tektonInput.js";

export const deploymentObjectSchema = z.object({
  name: z.string(),
  namespace: z.string(),
  description: text,
  projects: z.array(z.string()).describe("The names of the Projects that the Deployment deploys."),
  environments: z
    .array(z.string())
    .describe(
      "The Environment names in the Deployment, by the order of the Environment, then by name. " +
        "The PipelineRun list filter `environment` finds the runs of an Environment whose resource name is " +
        "`<deployment>-<name>`: the name that the Portal gives."
    ),
  status: statusSchema,
  message: statusMessageSchema,
  available: z.boolean().describe("False until the platform has set up the Deployment."),
  portalUrl: text.describe("Link to the Deployment page. Null when the Portal has no cluster name."),
});

export type DeploymentObject = z.infer<typeof deploymentObjectSchema>;

export const deploymentListInputSchema = z
  .object({ namespace: optionalNamespaceSchema, ...collectionInputShape })
  .strict();

export const deploymentListSchema = collectionSchema(deploymentObjectSchema);

export type DeploymentList = z.infer<typeof deploymentListSchema>;

export const deploymentRefShape = {
  deployment: tektonInputSchemas.k8sSubdomainName,
  namespace: optionalNamespaceSchema,
};

export const deploymentGetInputSchema = z.object(deploymentRefShape).strict();
