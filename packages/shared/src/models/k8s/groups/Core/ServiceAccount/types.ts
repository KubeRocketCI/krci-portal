import { z } from "../../../../../zod.js";
import { serviceAccountDraftSchema, serviceAccountSchema } from "./schema.js";

export type ServiceAccount = z.infer<typeof serviceAccountSchema>;
export type ServiceAccountDraft = z.infer<typeof serviceAccountDraftSchema>;
