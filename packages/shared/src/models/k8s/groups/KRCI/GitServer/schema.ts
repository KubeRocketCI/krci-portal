import { z } from "../../../../../zod.js";
import { kubeObjectBaseDraftSchema, kubeObjectBaseSchema } from "../../../common/index.js";
import { gitProviderEnum } from "../common/index.js";

const gitServerStatusEnum = z.enum(["ok", "failed"]);

const gitServerSpecSchema = z
  .object({
    gitHost: z.string(),
    gitProvider: gitProviderEnum.default("github"),
    gitUser: z.string().optional(),
    httpsPort: z.number().int(),
    nameSshKeySecret: z.string().min(1).optional(),
    secretRef: z.object({ name: z.string().min(1) }).optional(),
    skipWebhookSSLVerification: z.boolean().optional(),
    sshPort: z.number().int().optional(),
    tektonDisabled: z.boolean().optional(),
    webhookUrl: z.string().optional(),
  })
  .refine((spec) => (spec.secretRef === undefined) !== (spec.nameSshKeySecret === undefined), {
    message: "Exactly one of secretRef and nameSshKeySecret must be set",
  });

const gitServerStatusSchema = z.object({
  connected: z.boolean().optional(),
  error: z.string().optional(),
  status: gitServerStatusEnum.optional(),
});

export const gitServerSchema = kubeObjectBaseSchema
  .extend({
    spec: gitServerSpecSchema,
    status: gitServerStatusSchema.optional(),
  })
  .required();

export const gitServerDraftSchema = kubeObjectBaseDraftSchema.extend({
  spec: gitServerSpecSchema,
});
