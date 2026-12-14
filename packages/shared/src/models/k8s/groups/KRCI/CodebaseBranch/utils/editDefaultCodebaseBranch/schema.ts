import { z } from "../../../../../../../zod.js";
import { codebaseBranchSchema } from "../../schema.js";

export const editDefaultCodebaseBranchInputSchema = z.object({
  version: codebaseBranchSchema.shape.spec.shape.version,
});
