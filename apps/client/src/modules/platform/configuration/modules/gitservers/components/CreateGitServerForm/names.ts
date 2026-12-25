import z from "zod";
import { gitProviderEnum, gitServerSecretForm } from "@my-project/shared";
import { refineGitServerSecretFields } from "../../schema";
import { NAMES } from "./constants";

export { NAMES } from "./constants";

const baseSchema = z.object({
  [NAMES.GIT_HOST]: z.string().min(1, "Enter the Git server host."),
  [NAMES.GIT_PROVIDER]: z.enum(gitProviderEnum.options, { error: "Select Git provider." }),
  [NAMES.GIT_USER]: z.string().optional(),
  // The range is in refineGitServerSecretFields: a GitServer with secretRef has no SSH port.
  [NAMES.SSH_PORT]: z.coerce.number(),
  [NAMES.HTTPS_PORT]: z.coerce.number().int().min(1).max(65535),
  [NAMES.SKIP_WEBHOOK_SSL]: z.boolean(),
  [NAMES.TEKTON_DISABLED]: z.boolean(),
  [NAMES.OVERRIDE_WEBHOOK_URL]: z.boolean(),
  [NAMES.WEBHOOK_URL]: z.string().optional(),
  [NAMES.SSH_PRIVATE_KEY]: z.string().optional(),
  [NAMES.SSH_PUBLIC_KEY]: z.string().optional(),
  [NAMES.TOKEN]: z.string().optional(),
  [NAMES.SECRET_FORM]: z.enum(gitServerSecretForm),
  [NAMES.SECRET_REF_NAME]: z.string().optional(),
});

export const createGitServerFormSchema = baseSchema.superRefine(refineGitServerSecretFields);

export type CreateGitServerFormValues = z.infer<typeof createGitServerFormSchema>;
