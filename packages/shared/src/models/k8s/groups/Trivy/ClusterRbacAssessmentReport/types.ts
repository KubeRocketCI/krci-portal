import { z } from "../../../../../zod.js";
import { clusterRbacAssessmentReportSchema } from "./schema.js";

export type ClusterRbacAssessmentReport = z.infer<typeof clusterRbacAssessmentReportSchema>;
