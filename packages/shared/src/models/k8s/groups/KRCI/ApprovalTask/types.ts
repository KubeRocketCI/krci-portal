import { z } from "../../../../../zod.js";
import { approvalTaskActionSchema, approvalTaskSchema } from "./schema.js";

export type ApprovalTask = z.infer<typeof approvalTaskSchema>;
// export type ApprovalTaskDraft = z.infer<typeof approvalTaskDraftSchema>;

export type ApprovalTaskAction = z.infer<typeof approvalTaskActionSchema>;
