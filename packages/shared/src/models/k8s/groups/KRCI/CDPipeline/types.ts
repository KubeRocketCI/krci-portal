import { z } from "../../../../../zod.js";
import {
  cdPipelineDeploymentTypeEnum,
  cdPipelineDraftSchema,
  cdPipelineSchema,
  cdPipelineStatusEnum,
  createCDPipelineDraftInputSchema,
  editCDPipelineInputSchema,
} from "./schema.js";

export type CDPipeline = z.infer<typeof cdPipelineSchema>;
export type CDPipelineDraft = z.infer<typeof cdPipelineDraftSchema>;

export type CDPipelineStatus = z.infer<typeof cdPipelineStatusEnum>;
export type CDPipelineDeploymentType = z.infer<typeof cdPipelineDeploymentTypeEnum>;

export type CreateCDPipelineDraftInput = z.infer<typeof createCDPipelineDraftInputSchema>;

export type EditCDPipelineInput = z.infer<typeof editCDPipelineInputSchema>;
