import { z } from "../../../../../zod.js";
import { clusterRoleDraftSchema, clusterRoleSchema } from "./schema.js";

export type ClusterRole = z.infer<typeof clusterRoleSchema>;
export type ClusterRoleDraft = z.infer<typeof clusterRoleDraftSchema>;
