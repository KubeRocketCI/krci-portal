import { tektonInputSchemas } from "./tektonInput.js";

export const optionalNamespaceSchema = tektonInputSchemas.namespace
  .describe("Default: the default namespace of the Portal.")
  .optional();
