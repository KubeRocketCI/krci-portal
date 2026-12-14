import { z } from "../../../../../zod.js";
import { quickLinkDraftSchema, quickLinkSchema } from "./index.js";

export type QuickLink = z.infer<typeof quickLinkSchema>;
export type QuickLinkDraft = z.infer<typeof quickLinkDraftSchema>;
