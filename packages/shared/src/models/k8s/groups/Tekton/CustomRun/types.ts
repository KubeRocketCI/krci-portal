import { z } from "../../../../../zod.js";
import { customRunSchema } from "./schema.js";

export type CustomRun = z.infer<typeof customRunSchema>;
