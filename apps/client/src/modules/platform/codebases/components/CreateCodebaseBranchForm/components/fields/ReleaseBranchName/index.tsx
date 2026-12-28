import { useCreateCodebaseBranchForm } from "../../../providers/form/hooks";
import { CODEBASE_BRANCH_FORM_NAMES } from "../../../constants";

export const ReleaseBranchName = () => {
  const form = useCreateCodebaseBranchForm();

  return (
    <div>
      <form.AppField name={CODEBASE_BRANCH_FORM_NAMES.releaseBranchName.name as "releaseBranchName"}>
        {(field) => (
          <field.FormTextField
            label="Branch Name"
            tooltipText="Type the branch name that will be created in the Version Control System."
            placeholder="Enter Branch Name"
            disabled
          />
        )}
      </form.AppField>
    </div>
  );
};
