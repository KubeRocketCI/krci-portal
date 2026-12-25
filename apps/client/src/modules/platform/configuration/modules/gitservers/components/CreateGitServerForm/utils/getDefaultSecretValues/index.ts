import { createGitServerSecretName, getGitServerSecretForms } from "@my-project/shared";
import type { GitProvider } from "@my-project/shared";
import { NAMES } from "../../constants";

export const getDefaultSecretValues = (provider: GitProvider, hasSecretRef: boolean) => ({
  [NAMES.SECRET_FORM]: getGitServerSecretForms(provider, hasSecretRef)[0],
  [NAMES.SECRET_REF_NAME]: createGitServerSecretName(provider, provider),
});
