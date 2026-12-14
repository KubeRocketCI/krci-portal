import { z } from "../../../../../zod.js";
import { clusterInterceptorSchema } from "./schema.js";

export type ClusterInterceptor = z.infer<typeof clusterInterceptorSchema>;
