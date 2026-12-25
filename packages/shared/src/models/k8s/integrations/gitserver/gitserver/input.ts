import { z } from "../../../../../zod.js";
import { k8sResourceNameSchema } from "../../../common/index.js";
import { gitProviderEnum } from "../../../groups/KRCI/common/index.js";

const commonShape = {
  gitHost: z.string(),
  gitProvider: gitProviderEnum,
  httpsPort: z.number(),
  skipWebhookSSLVerification: z.boolean(),
  tektonDisabled: z.boolean().optional(),
  webhookUrl: z.string().optional(),
};

// Strict: an input with the fields of the two forms is refused, not cut to one form.
export const sshGitServerInputSchema = z.strictObject({
  ...commonShape,
  nameSshKeySecret: z.string(),
  gitUser: z.string(),
  sshPort: z.number(),
});

export const secretRefGitServerInputSchema = z.strictObject({
  ...commonShape,
  secretRef: z.object({ name: k8sResourceNameSchema }),
});

export const gitServerInputSchema = z.union([sshGitServerInputSchema, secretRefGitServerInputSchema]);

export type GitServerInput = z.infer<typeof gitServerInputSchema>;
