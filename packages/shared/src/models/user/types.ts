import { z } from "../../zod.js";
import { OIDCUserSchema } from "./schema.js";

export type OIDCUser = z.infer<typeof OIDCUserSchema>;
