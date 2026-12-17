import { ZodError } from "../../../../../../../zod.js";
import { k8sStageConfig, stageLabels } from "../../index.js";
import { StageDraft, CreateStageDraftInput } from "../../types.js";
import { stageDraftSchema, createStageDraftInputSchema } from "../../schema.js";

const { kind, apiVersion } = k8sStageConfig;

export const createStageDraftObject = (input: CreateStageDraftInput): StageDraft => {
  const parsedInput = createStageDraftInputSchema.safeParse(input);

  if (!parsedInput.success) {
    throw new ZodError(parsedInput.error.issues);
  }

  const draft: StageDraft = {
    apiVersion,
    kind,
    metadata: {
      name: `${input.cdPipeline}-${input.name}`,
      labels: {
        [stageLabels.cdPipeline]: input.cdPipeline,
      },
    },
    spec: {
      cdPipeline: input.cdPipeline,
      cleanTemplate: input.cleanTemplate,
      clusterName: input.clusterName,
      description: input.description,
      name: input.name,
      namespace: input.namespace,
      order: input.order,
      qualityGates: input.qualityGates,
      source: input.source,
      triggerTemplate: input.triggerTemplate,
      triggerType: input.triggerType,
    },
  };

  const parsedDraft = stageDraftSchema.safeParse(draft);

  if (!parsedDraft.success) {
    throw new ZodError(parsedDraft.error.issues);
  }

  return parsedDraft.data;
};
