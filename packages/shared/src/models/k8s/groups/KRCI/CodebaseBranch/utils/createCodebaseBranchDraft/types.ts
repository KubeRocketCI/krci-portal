import { z } from "../../../../../../../zod.js";
import { createCodebaseBranchDraftInputSchema } from "./schema.js";

export type CreateCodebaseBranchDraftInput = z.infer<typeof createCodebaseBranchDraftInputSchema>;
