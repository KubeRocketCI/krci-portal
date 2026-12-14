import { z } from "../../../../../zod.js";
import { gatewayDraftSchema, gatewaySchema } from "./schema.js";

export type Gateway = z.infer<typeof gatewaySchema>;
export type GatewayDraft = z.infer<typeof gatewayDraftSchema>;
