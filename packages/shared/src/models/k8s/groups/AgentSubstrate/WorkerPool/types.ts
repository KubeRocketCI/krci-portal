import { z } from "../../../../../zod.js";
import { workerPoolSchema } from "./schema.js";

export type WorkerPool = z.infer<typeof workerPoolSchema>;
