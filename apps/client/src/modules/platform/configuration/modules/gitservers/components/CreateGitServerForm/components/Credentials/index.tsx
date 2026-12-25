import React from "react";
import { useStore } from "@tanstack/react-form";
import { NAMES } from "../../constants";
import { useCreateGitServerForm } from "../../providers/form/hooks";
import { SecretForm, SecretRefName, SSHPrivateKey, SSHPublicKey, Token } from "./components/fields";
import { getGitServerSecretForms, gitProvider, gitServerSecretForm } from "@my-project/shared";
import { Shield } from "lucide-react";
import { FormSection } from "@/core/components/FormSection";

export const CredentialsForm = ({ hasSecretRef }: { hasSecretRef: boolean }) => {
  const form = useCreateGitServerForm();
  const gitProviderValue = useStore(form.store, (state) => state.values[NAMES.GIT_PROVIDER]);
  const secretFormValue = useStore(form.store, (state) => state.values[NAMES.SECRET_FORM]);

  const secretForms = gitProviderValue ? getGitServerSecretForms(gitProviderValue, hasSecretRef) : [];

  const secretFieldsRenderer = React.useCallback(() => {
    if (secretFormValue === gitServerSecretForm.existingSecret) {
      return <SecretRefName />;
    }

    switch (gitProviderValue) {
      case gitProvider.gerrit:
        return (
          <>
            <div>
              <SSHPrivateKey />
            </div>
            <div>
              <SSHPublicKey />
            </div>
          </>
        );
      case gitProvider.github:
      case gitProvider.gitlab:
      case gitProvider.bitbucket:
        return (
          <>
            <div>
              <SSHPrivateKey />
            </div>
            <div>
              <Token />
            </div>
          </>
        );
      default:
        return null;
    }
  }, [gitProviderValue, secretFormValue]);

  return (
    <FormSection icon={Shield} title="Authentication">
      <div className="flex flex-col gap-4">
        {secretForms.length > 1 && <SecretForm secretForms={secretForms} />}
        {secretFieldsRenderer()}
      </div>
    </FormSection>
  );
};
