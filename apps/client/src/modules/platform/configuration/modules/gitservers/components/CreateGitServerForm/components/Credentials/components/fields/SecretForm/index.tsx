import type { GitServerSecretForm } from "@my-project/shared";
import { NAMES } from "../../../../../constants";
import { useCreateGitServerForm } from "../../../../../providers/form/hooks";
import { SECRET_FORM_LABELS } from "@/modules/platform/configuration/modules/gitservers/schema";

export const SecretForm = ({ secretForms }: { secretForms: readonly GitServerSecretForm[] }) => {
  const form = useCreateGitServerForm();

  return (
    <form.AppField name={NAMES.SECRET_FORM}>
      {(field) => (
        <field.FormRadioGroup
          label="Credentials"
          options={secretForms.map((value) => ({ value, label: SECRET_FORM_LABELS[value] }))}
        />
      )}
    </form.AppField>
  );
};
