import { z } from "../../../../../zod.js";
import { clusterInfraAssessmentReportSchema } from "./schema.js";

export type ClusterInfraAssessmentReport = z.infer<typeof clusterInfraAssessmentReportSchema>;
