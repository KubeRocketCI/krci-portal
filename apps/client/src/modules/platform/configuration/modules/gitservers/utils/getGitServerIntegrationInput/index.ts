import { createGitServerSecretName, gitProvider, gitServerSecretForm } from "@my-project/shared";
import type { GitProvider, GitServer, GitServerSecretForm, Secret } from "@my-project/shared";
import type { RouterInput } from "@my-project/trpc";

type ManageGitServerIntegrationInput = RouterInput["k8s"]["manageGitServerIntegration"];

export interface GitServerFormValues {
  gitHost: string;
  gitProvider: GitProvider;
  gitUser?: string;
  sshPort: number;
  httpsPort: number;
  skipWebhookSSLVerification: boolean;
  tektonDisabled: boolean;
  overrideWebhookURL: boolean;
  webhookURL?: string;
  secretForm: GitServerSecretForm;
  secretRefName?: string;
  sshPrivateKey?: string;
  sshPublicKey?: string;
  token?: string;
}

interface Target {
  clusterName: string;
  namespace: string;
}

interface Resources {
  name: string;
  nameSshKeySecret: string;
  gitServer: GitServer | undefined;
  secret: Secret | undefined;
}

const getResourceSlices = (
  values: GitServerFormValues,
  { name, nameSshKeySecret, gitServer, secret }: Resources
): Pick<ManageGitServerIntegrationInput, "gitServer" | "secret"> => {
  const common = {
    name,
    gitHost: values.gitHost,
    gitProvider: values.gitProvider,
    httpsPort: values.httpsPort,
    skipWebhookSSLVerification: values.skipWebhookSSLVerification,
    tektonDisabled: values.tektonDisabled,
    webhookUrl: values.overrideWebhookURL ? (values.webhookURL ?? "") : undefined,
    currentResource: gitServer,
  };

  if (values.secretForm === gitServerSecretForm.existingSecret) {
    return { gitServer: { ...common, secretRef: { name: (values.secretRefName ?? "").trim() } } };
  }

  const sshPrivateKey = values.sshPrivateKey ?? "";

  return {
    gitServer: { ...common, gitUser: values.gitUser ?? "", nameSshKeySecret, sshPort: values.sshPort },
    secret:
      values.gitProvider === gitProvider.gerrit
        ? {
            gitProvider: values.gitProvider,
            sshPrivateKey,
            sshPublicKey: (values.sshPublicKey ?? "").trim(),
            currentResource: secret,
          }
        : {
            gitProvider: values.gitProvider,
            sshPrivateKey,
            token: (values.token ?? "").trim(),
            currentResource: secret,
          },
  };
};

export const getCreateGitServerInput = (
  values: GitServerFormValues,
  target: Target
): ManageGitServerIntegrationInput => {
  const slices = getResourceSlices(values, {
    name: values.gitProvider,
    nameSshKeySecret: createGitServerSecretName(values.gitProvider, values.gitProvider),
    gitServer: undefined,
    secret: undefined,
  });

  return { ...target, mode: "create", dirtyFields: { gitServer: true, secret: !!slices.secret }, ...slices };
};

export const getEditGitServerInput = (
  values: GitServerFormValues & { nameSshKeySecret?: string },
  target: Target,
  live: { gitServer: GitServer; secret: Secret | undefined; dirty: { gitServer: boolean; secret: boolean } }
): ManageGitServerIntegrationInput => {
  const slices = getResourceSlices(values, {
    name: live.gitServer.metadata.name,
    nameSshKeySecret: values.nameSshKeySecret ?? "",
    gitServer: live.gitServer,
    secret: live.secret,
  });

  return {
    ...target,
    mode: "edit",
    dirtyFields: { gitServer: live.dirty.gitServer, secret: !!slices.secret && live.dirty.secret },
    ...slices,
  };
};
