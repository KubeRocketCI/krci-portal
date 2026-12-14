import { z } from "../../../../../zod.js";
import { taskDraftSchema, taskSchema } from "./schema.js";

export type Task = z.infer<typeof taskSchema>;

export type TaskDraft = z.infer<typeof taskDraftSchema>;
