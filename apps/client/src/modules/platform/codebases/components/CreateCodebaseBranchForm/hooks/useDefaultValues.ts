import React from "react";
import { CODEBASE_BRANCH_FORM_NAMES } from "../constants";
import type { CreateCodebaseBranchFormValues } from "../types";
import type { Codebase, CodebaseBranch } from "@my-project/shared";
import { getVersionAndPostfixFromVersioningString, resolveCodebaseBranchDefaults } from "@my-project/shared";

interface UseDefaultValuesProps {
  codebase: Codebase;
  defaultBranch: CodebaseBranch | undefined;
  pipelines: {
    review?: string;
    build?: string;
    security?: string;
  };
}

export const useDefaultValues = ({ codebase, defaultBranch, pipelines }: UseDefaultValuesProps) => {
  const { fromCommit, version: defaultVersion } = resolveCodebaseBranchDefaults({
    codebase,
    defaultBranch,
    gitServer: undefined,
  });

  return React.useMemo(() => {
    let base: Partial<CreateCodebaseBranchFormValues> = {
      [CODEBASE_BRANCH_FORM_NAMES.fromCommit.name]: fromCommit,
      [CODEBASE_BRANCH_FORM_NAMES.fromType.name]: "branch",
      [CODEBASE_BRANCH_FORM_NAMES.release.name]: false,
      [CODEBASE_BRANCH_FORM_NAMES.reviewPipeline.name]: pipelines?.review,
      [CODEBASE_BRANCH_FORM_NAMES.buildPipeline.name]: pipelines?.build,
      [CODEBASE_BRANCH_FORM_NAMES.securityPipeline.name]: pipelines?.security,
      [CODEBASE_BRANCH_FORM_NAMES.branchName.name]: "",
      [CODEBASE_BRANCH_FORM_NAMES.releaseBranchName.name]: "",
    };

    if (!defaultVersion) {
      return base;
    }

    const { version, postfix } = getVersionAndPostfixFromVersioningString(defaultVersion);

    base = {
      ...base,
      [CODEBASE_BRANCH_FORM_NAMES.version.name]: defaultVersion,
      [CODEBASE_BRANCH_FORM_NAMES.releaseBranchVersionStart.name]: version,
      [CODEBASE_BRANCH_FORM_NAMES.releaseBranchVersionPostfix.name]: postfix,
      [CODEBASE_BRANCH_FORM_NAMES.defaultBranchVersionStart.name]: version,
      [CODEBASE_BRANCH_FORM_NAMES.defaultBranchVersionPostfix.name]: postfix,
    };

    return base;
  }, [pipelines?.review, pipelines?.build, pipelines?.security, defaultVersion, fromCommit]);
};
