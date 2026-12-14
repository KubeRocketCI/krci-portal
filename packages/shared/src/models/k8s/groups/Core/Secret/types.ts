import { z } from "../../../../../zod.js";
import { secretDraftSchema, secretSchema } from "./schema.js";

export type Secret = z.infer<typeof secretSchema>;
export type SecretDraft = z.infer<typeof secretDraftSchema>;
