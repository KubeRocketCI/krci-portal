import { safeEncode } from "../../../../../../../utils/index.js";
import { ZodError } from "../../../../../../../zod.js";
import { codebaseDraftSecretSchema, createCodebaseDraftSecretInputSchema } from "../../schema.js";
import { CodebaseDraftSecret, CreateCodebaseDraftSecretInput } from "../../types.js";

export const createCodebaseDraftSecretObject = (input: CreateCodebaseDraftSecretInput): CodebaseDraftSecret => {
  const parsedInput = createCodebaseDraftSecretInputSchema.safeParse(input);

  if (!parsedInput.success) {
    throw new ZodError(parsedInput.error.issues);
  }

  const draft = {
    apiVersion: "v1",
    kind: "Secret",
    metadata: {
      name: `repository-codebase-${input.codebaseName}-temp`,
    },
    data: {
      username: safeEncode(input.username)!,
      password: safeEncode(input.password)!,
    },
  };

  const parsedDraft = codebaseDraftSecretSchema.safeParse(draft);

  if (!parsedDraft.success) {
    throw new ZodError(parsedDraft.error.issues);
  }

  return parsedDraft.data;
};
