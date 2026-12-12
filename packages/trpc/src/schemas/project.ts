import { codebaseTypeEnum } from "@my-project/shared";
import { z } from "zod";
import { collectionInputShape, collectionSchema } from "../utils/collection/index.js";
import { optionalNamespaceSchema } from "./pipelineRunNamespace.js";
import { tektonInputSchemas } from "./tektonInput.js";

/** Not an enum, and nullable: a Codebase value that the Portal does not know must not fail a list. */
const text = z.string().nullable();

export const projectObjectSchema = z.object({
  name: z.string(),
  namespace: z.string(),
  type: text.describe("The value that the list filter `type` takes."),
  language: text,
  buildTool: text,
  framework: text,
  gitServer: text.describe("The name of the Git server that holds the repository."),
  gitUrl: text.describe("The web address of the repository. Null until the platform sets it."),
  defaultBranch: text.describe("The Git branch name of the default Branch."),
  ciTool: text.describe("`tekton` or `gitlab`. The build call starts a build only for `tekton`."),
  versioningType: text,
  status: text.describe("The status that the platform reports, for example `created`, `in_progress`, `failed`."),
  message: text.describe("The detailed message of the status."),
  available: z.boolean().describe("False until the platform has set up the Project."),
  portalUrl: text,
});

export type ProjectObject = z.infer<typeof projectObjectSchema>;

export const projectListInputSchema = z
  .object({
    namespace: optionalNamespaceSchema,
    // The options of the shared schema: a shared schema is of another zod copy.
    type: z.enum(codebaseTypeEnum.options).describe("The exact Project type.").optional(),
    search: z
      .string()
      .min(1)
      .max(253)
      .regex(/^[A-Za-z0-9.-]+$/)
      .describe("A part of the Project name: letters, digits, hyphens and dots. Not case-sensitive.")
      .optional(),
    ...collectionInputShape,
  })
  .strict();

export const projectListSchema = collectionSchema(projectObjectSchema);

export const projectGetInputSchema = z
  .object({
    project: tektonInputSchemas.k8sSubdomainName,
    namespace: optionalNamespaceSchema,
  })
  .strict();

export type ProjectList = z.infer<typeof projectListSchema>;
