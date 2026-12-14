import { z } from "../../../../../zod.js";
import {
  kubeObjectBaseDraftSchema,
  kubeObjectBaseSchema,
  kubeObjectDraftMetadataSchema,
  kubeObjectMetadataSchema,
} from "../../../common/index.js";
import { krciCommonLabelsSchema } from "../index.js";
import { quickLinkLabels } from "./labels.js";

export const systemQuickLinksEnum = z.enum([
  "argocd",
  "chat-assistant",
  "defectdojo",
  "dependency-track",
  "monitoring",
  "logging",
  "nexus",
  "sonar",
]);

export const quickLinkTypeEnum = z.enum(["default", "system"]);

// Export the enum values for use in code
export const systemQuickLink = systemQuickLinksEnum.enum;
export const quickLinkType = quickLinkTypeEnum.enum;

const quickLinkSpecSchema = z.object({
  icon: z.string(),
  type: quickLinkTypeEnum,
  url: z.string(),
  visible: z.boolean(),
});

const quickLinkLabelsSchema = krciCommonLabelsSchema.extend({
  [quickLinkLabels.provider]: z.string().optional(),
});

export const quickLinkSchema = kubeObjectBaseSchema.extend({
  metadata: kubeObjectMetadataSchema.extend({
    labels: quickLinkLabelsSchema.optional(),
  }),
  spec: quickLinkSpecSchema,
});

export const quickLinkDraftSchema = kubeObjectBaseDraftSchema.extend({
  metadata: kubeObjectDraftMetadataSchema.extend({
    labels: quickLinkLabelsSchema.optional(),
  }),
  spec: quickLinkSpecSchema,
});
