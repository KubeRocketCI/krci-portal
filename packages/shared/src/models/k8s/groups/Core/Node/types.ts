import { z } from "../../../../../zod.js";
import { nodeDraftSchema, nodeSchema } from "./schema.js";

export type Node = z.infer<typeof nodeSchema>;
export type NodeDraft = z.infer<typeof nodeDraftSchema>;
