import { GitServer } from "../../../../groups/KRCI/index.js";
import { editResource } from "../../../utils.js";
import { Draft } from "immer";
import { GitServerInput, gitServerInputSchema } from "../input.js";

export const editGitServer = (existingGitServer: GitServer, input: GitServerInput): GitServer => {
  return editResource(existingGitServer, input, gitServerInputSchema, (draft: Draft<GitServer>, validatedInput) => {
    if (!draft.spec) {
      draft.spec = {} as GitServer["spec"];
    }

    draft.spec.gitHost = validatedInput.gitHost;
    draft.spec.gitProvider = validatedInput.gitProvider;
    draft.spec.httpsPort = validatedInput.httpsPort;

    if ("secretRef" in validatedInput) {
      draft.spec.secretRef = validatedInput.secretRef;
      delete draft.spec.nameSshKeySecret;
      delete draft.spec.gitUser;
      delete draft.spec.sshPort;
    } else {
      draft.spec.nameSshKeySecret = validatedInput.nameSshKeySecret;
      draft.spec.gitUser = validatedInput.gitUser;
      draft.spec.sshPort = validatedInput.sshPort;
      delete draft.spec.secretRef;
    }

    draft.spec.skipWebhookSSLVerification = validatedInput.skipWebhookSSLVerification;

    if (validatedInput.tektonDisabled !== undefined) {
      draft.spec.tektonDisabled = validatedInput.tektonDisabled;
    } else {
      delete draft.spec.tektonDisabled;
    }

    if (validatedInput.webhookUrl) {
      draft.spec.webhookUrl = validatedInput.webhookUrl;
    } else {
      delete draft.spec.webhookUrl;
    }
  });
};
