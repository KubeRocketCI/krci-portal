import { z } from "../../../../../zod.js";
import { eventListenerSchema } from "./schema.js";

export type EventListener = z.infer<typeof eventListenerSchema>;
