import { z } from "../../../../../../../zod.js";
import { codebaseBranchSchema } from "../../schema.js";

export const editCodebaseBranchInputSchema = z.object({
  pipelines: codebaseBranchSchema.shape.spec.shape.pipelines,
});
