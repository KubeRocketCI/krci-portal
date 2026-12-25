import z from "zod";
import { gitProvider, gitServerSecretForm, k8sResourceNameSchema } from "@my-project/shared";
import type { GitServerSecretForm } from "@my-project/shared";
import type { FormGuideFieldDescription } from "@/core/providers/FormGuide/types";
import type { GitServerFormValues } from "./utils/getGitServerIntegrationInput";

export const SECRET_FORM_LABELS: Record<GitServerSecretForm, string> = {
  [gitServerSecretForm.sshKey]: "SSH key",
  [gitServerSecretForm.existingSecret]: "Existing secret",
};

export const SSH_KEY_FORM_HINT = "Visible when the Git Server uses an SSH key";

export const SECRET_REF_NAME_GUIDE = {
  fieldName: "secretRefName",
  label: "Secret name",
  description: "Name of a secret in the namespace of the Git Server. The Portal does not create or change this secret.",
  notes: ["Required keys: token, username, secretString"],
  visibilityHint: "Visible when the Git Server uses an existing secret",
} satisfies FormGuideFieldDescription;

type SecretFieldValues = Pick<
  GitServerFormValues,
  "gitProvider" | "secretForm" | "gitUser" | "secretRefName" | "sshPrivateKey" | "sshPublicKey" | "token"
> & { sshPort: number };

const addFieldIssue = (ctx: z.RefinementCtx, path: keyof SecretFieldValues, message: string) =>
  ctx.addIssue({ code: "custom", message, path: [path] });

export const refineGitServerSecretFields = (data: SecretFieldValues, ctx: z.RefinementCtx) => {
  if (data.secretForm === gitServerSecretForm.existingSecret) {
    if (!k8sResourceNameSchema.safeParse((data.secretRefName ?? "").trim()).success) {
      addFieldIssue(ctx, "secretRefName", "Enter the name of a secret in the namespace of the Git Server.");
    }

    return;
  }

  if (!data.gitUser) {
    addFieldIssue(ctx, "gitUser", "Enter the Git user.");
  }

  if (!Number.isInteger(data.sshPort) || data.sshPort < 1 || data.sshPort > 65535) {
    addFieldIssue(ctx, "sshPort", "Enter an SSH port from 1 to 65535.");
  }

  if (!data.sshPrivateKey) {
    addFieldIssue(ctx, "sshPrivateKey", "Paste your private SSH key for authentication.");
  }

  if (data.gitProvider === gitProvider.gerrit) {
    if (!(data.sshPublicKey ?? "").trim()) {
      addFieldIssue(ctx, "sshPublicKey", "Paste your public SSH key for Gerrit.");
    }
  } else if (!(data.token ?? "").trim()) {
    addFieldIssue(ctx, "token", "Enter the token for authentication.");
  }
};
