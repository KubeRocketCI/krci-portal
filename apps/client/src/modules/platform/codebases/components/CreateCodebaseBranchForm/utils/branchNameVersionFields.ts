import { createBranchVersion } from "@my-project/shared";
import type { CreateCodebaseBranchFormValues } from "../types";

/** The version fields that a change of the Branch name sets. Empty for a release Branch or a Default Branch with no version. */
export const branchNameVersionFields = (
  values: Pick<CreateCodebaseBranchFormValues, "release" | "releaseBranchVersionStart" | "branchName">,
  defaultBranchVersion: string | undefined
): Partial<Pick<CreateCodebaseBranchFormValues, "releaseBranchVersionPostfix" | "version">> => {
  if (values.release || !defaultBranchVersion) {
    return {};
  }

  const { version, postfix } = createBranchVersion(
    values.releaseBranchVersionStart,
    defaultBranchVersion,
    values.branchName
  );

  return { releaseBranchVersionPostfix: postfix, version };
};
