import { z } from "../../../../../zod.js";
import { clusterRoleBindingDraftSchema, clusterRoleBindingSchema } from "./schema.js";

export type ClusterRoleBinding = z.infer<typeof clusterRoleBindingSchema>;
export type ClusterRoleBindingDraft = z.infer<typeof clusterRoleBindingDraftSchema>;
