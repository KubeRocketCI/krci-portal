import { z } from "../../../../../zod.js";
import { roleBindingDraftSchema, roleBindingSchema } from "./schema.js";

export type RoleBinding = z.infer<typeof roleBindingSchema>;
export type RoleBindingDraft = z.infer<typeof roleBindingDraftSchema>;
