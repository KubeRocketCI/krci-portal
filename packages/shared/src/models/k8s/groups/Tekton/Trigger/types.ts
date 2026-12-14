import { z } from "../../../../../zod.js";
import { triggerSchema } from "./schema.js";

export type Trigger = z.infer<typeof triggerSchema>;
