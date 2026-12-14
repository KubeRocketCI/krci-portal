import { z } from "../../../../../zod.js";
import { codebaseBranchDraftSchema, codebaseBranchSchema } from "./schema.js";

export type CodebaseBranch = z.infer<typeof codebaseBranchSchema>;
export type CodebaseBranchDraft = z.infer<typeof codebaseBranchDraftSchema>;
