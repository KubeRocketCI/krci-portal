import { z } from "../../../../../zod.js";
import { interceptorSchema } from "./schema.js";

export type Interceptor = z.infer<typeof interceptorSchema>;
