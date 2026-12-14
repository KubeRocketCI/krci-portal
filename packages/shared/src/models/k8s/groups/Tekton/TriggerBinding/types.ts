import { z } from "../../../../../zod.js";
import { triggerBindingSchema } from "./schema.js";

export type TriggerBinding = z.infer<typeof triggerBindingSchema>;
