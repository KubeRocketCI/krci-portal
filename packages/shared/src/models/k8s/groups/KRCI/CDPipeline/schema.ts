import { z } from "../../../../../zod.js";
import { kubeObjectBaseDraftSchema, kubeObjectBaseSchema } from "../../../common/index.js";
import { krciStatusEnum } from "../common/index.js";

export const cdPipelineStatusEnum = krciStatusEnum;

export const cdPipelineResultEnum = z.enum(["success", "error"]);

export const cdPipelineDeploymentTypeEnum = z.enum(["container", "custom"]);

const cdPipelineSpecSchema = z.object({
  applications: z.array(z.string()).min(1),
  applicationsToPromote: z.array(z.string()).nullable().optional(),
  deploymentType: cdPipelineDeploymentTypeEnum.default("container"),
  description: z.string().optional(),
  inputDockerStreams: z.array(z.string()).min(1),
  name: z.string().min(2),
});

const cdPipelineStatusSchema = z.object({
  action: z.string(),
  available: z.boolean().default(false),
  detailed_message: z.string().optional(),
  last_time_updated: z.string().datetime(),
  result: z.enum(["success", "error"]),
  status: z.string(),
  username: z.string(),
  value: z.string(),
});

export const cdPipelineSchema = kubeObjectBaseSchema.extend({
  spec: cdPipelineSpecSchema,
  status: cdPipelineStatusSchema.optional(),
});

export const cdPipelineDraftSchema = kubeObjectBaseDraftSchema.extend({
  spec: cdPipelineSpecSchema,
});

export const createCDPipelineDraftInputSchema = z.object({
  applications: cdPipelineDraftSchema.shape.spec.shape.applications,
  applicationsToPromote: cdPipelineDraftSchema.shape.spec.shape.applicationsToPromote,
  deploymentType: cdPipelineDraftSchema.shape.spec.shape.deploymentType,
  description: cdPipelineDraftSchema.shape.spec.shape.description,
  inputDockerStreams: cdPipelineDraftSchema.shape.spec.shape.inputDockerStreams,
  name: cdPipelineDraftSchema.shape.spec.shape.name,
});

export const editCDPipelineInputSchema = z.object({
  description: cdPipelineSpecSchema.shape.description,
  applications: cdPipelineSpecSchema.shape.applications,
  inputDockerStreams: cdPipelineSpecSchema.shape.inputDockerStreams,
  applicationsToPromote: cdPipelineSpecSchema.shape.applicationsToPromote,
});
