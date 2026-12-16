import { z } from "@my-project/shared";
import { collectionInputShape, collectionSchema } from "../utils/collection/index.js";
import { nullableTextSchema as text, statusMessageSchema, statusSchema } from "./nullableText.js";
import { projectRefShape } from "./project.js";
import { tektonInputSchemas } from "./tektonInput.js";

export const branchObjectSchema = z.object({
  name: z.string().describe("The Git branch name. It identifies the Branch in its Project."),
  project: z.string(),
  default: z.boolean().describe("True when the name is equal to the `defaultBranch` of the Project."),
  release: z.boolean(),
  version: text.describe("Null when the versioning type of the Project gives a Branch no version."),
  buildPipeline: text,
  reviewPipeline: text,
  securityPipeline: text,
  lastSuccessfulBuild: text.describe("Build number. Null before the first successful build."),
  status: statusSchema,
  message: statusMessageSchema.describe(
    "The detailed message of the status. For a stale Branch with the status `created`: the message of the `Stale` condition, " +
      "null with no `Stale` condition."
  ),
  available: z
    .boolean()
    .describe(
      "True when the status is `created` and the Branch is not stale. The build call starts a build only then."
    ),
  stale: z
    .boolean()
    .describe(
      "True when the codebase operator did not find the Git branch in the Git repository at its last check. " +
        "False for the default Branch of the Project: the operator does not check it."
    ),
  portalUrl: text.describe("Link to the Branches tab of the Project page. Null when the Portal has no cluster name."),
});

export type BranchObject = z.infer<typeof branchObjectSchema>;

export const branchListInputSchema = z.object({ ...projectRefShape, ...collectionInputShape }).strict();

export const branchListSchema = collectionSchema(branchObjectSchema);

export type BranchList = z.infer<typeof branchListSchema>;

export const branchPathSchema = tektonInputSchemas.gitBranchName.describe(
  "The Git branch name. Send each slash as `%2F`."
);

export const branchRefShape = {
  ...projectRefShape,
  branch: branchPathSchema,
};

export const branchGetInputSchema = z.object(branchRefShape).strict();

export const branchCreateInputSchema = z
  .object({
    project: projectRefShape.project,
    name: tektonInputSchemas.gitBranchName.describe("The Git branch name of the new Branch."),
  })
  .strict();
