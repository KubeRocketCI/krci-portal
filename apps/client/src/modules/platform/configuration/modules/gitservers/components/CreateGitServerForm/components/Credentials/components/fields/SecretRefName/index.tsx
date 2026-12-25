import { NAMES } from "../../../../../constants";
import { SECRET_REF_NAME_GUIDE } from "@/modules/platform/configuration/modules/gitservers/schema";
import { useCreateGitServerForm } from "../../../../../providers/form/hooks";

export const SecretRefName = () => {
  const form = useCreateGitServerForm();

  return (
    <form.AppField name={NAMES.SECRET_REF_NAME}>
      {(field) => (
        <field.FormTextField
          label={SECRET_REF_NAME_GUIDE.label}
          tooltipText={SECRET_REF_NAME_GUIDE.description}
          placeholder="Enter secret name"
        />
      )}
    </form.AppField>
  );
};
