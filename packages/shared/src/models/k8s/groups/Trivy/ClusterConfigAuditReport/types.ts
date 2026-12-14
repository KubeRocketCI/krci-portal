import { z } from "../../../../../zod.js";
import { clusterConfigAuditReportSchema } from "./schema.js";

export type ClusterConfigAuditReport = z.infer<typeof clusterConfigAuditReportSchema>;
