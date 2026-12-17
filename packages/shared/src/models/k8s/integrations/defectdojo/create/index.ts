import { safeEncode } from "../../../../../utils/index.js";
import { SecretDraft, secretDraftSchema } from "../../../groups/Core/index.js";
import { integrationSecretName, SECRET_LABEL_SECRET_TYPE, SECRET_LABEL_INTEGRATION_SECRET } from "../../constants.js";
import { z, ZodError } from "../../../../../zod.js";

const createDefectDojoIntegrationSecretDraftSchema = z.object({
  token: z.string(),
  url: z.string(),
});

export const createDefectDojoIntegrationSecretDraft = (
  input: z.infer<typeof createDefectDojoIntegrationSecretDraftSchema>
): SecretDraft => {
  const parsedInput = createDefectDojoIntegrationSecretDraftSchema.safeParse(input);

  if (!parsedInput.success) {
    throw new ZodError(parsedInput.error.issues);
  }

  const draft: SecretDraft = {
    apiVersion: "v1",
    kind: "Secret",
    metadata: {
      name: integrationSecretName.DEFECT_DOJO,
      labels: {
        [SECRET_LABEL_SECRET_TYPE]: "defectdojo",
        [SECRET_LABEL_INTEGRATION_SECRET]: "true",
      },
    },
    type: "Opaque",
    data: {
      token: safeEncode(input.token) || "",
      url: safeEncode(input.url) || "",
    },
  };

  const parsedDraft = secretDraftSchema.safeParse(draft);

  if (!parsedDraft.success) {
    throw new ZodError(parsedDraft.error.issues);
  }

  return parsedDraft.data;
};
