import { z, ZodError } from "../../../../../../zod.js";
import { GitServerDraft, gitServerDraftSchema, k8sGitServerConfig } from "../../../../groups/KRCI/index.js";
import { secretRefGitServerInputSchema, sshGitServerInputSchema } from "../input.js";

const nameShape = { name: z.string() };

const createGitServerDraftSchema = z.union([
  sshGitServerInputSchema.extend(nameShape),
  secretRefGitServerInputSchema.extend(nameShape),
]);

export const createGitServerDraft = (input: z.infer<typeof createGitServerDraftSchema>): GitServerDraft => {
  const parsedInput = createGitServerDraftSchema.safeParse(input);

  if (!parsedInput.success) {
    throw new ZodError(parsedInput.error.issues);
  }

  const draft: GitServerDraft = {
    apiVersion: k8sGitServerConfig.apiVersion,
    kind: k8sGitServerConfig.kind,
    metadata: {
      name: input.name,
    },
    spec: {
      gitHost: input.gitHost,
      gitProvider: input.gitProvider,
      ...("secretRef" in input
        ? { secretRef: input.secretRef }
        : { nameSshKeySecret: input.nameSshKeySecret, gitUser: input.gitUser, sshPort: input.sshPort }),
      httpsPort: input.httpsPort,
      skipWebhookSSLVerification: input.skipWebhookSSLVerification,
      tektonDisabled: input.tektonDisabled ?? false,
    },
  };

  if (input.webhookUrl) {
    draft.spec.webhookUrl = input.webhookUrl;
  }

  const parsedDraft = gitServerDraftSchema.safeParse(draft);

  if (!parsedDraft.success) {
    throw new ZodError(parsedDraft.error.issues);
  }

  return parsedDraft.data;
};
