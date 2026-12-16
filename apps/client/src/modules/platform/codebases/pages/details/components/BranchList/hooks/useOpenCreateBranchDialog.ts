import React from "react";
import { checkIsDefaultBranch, resolveCodebaseBranchDefaults } from "@my-project/shared";
import { useDialogContext } from "@/core/providers/Dialog/hooks";
import { CreateCodebaseBranchDialog } from "@/modules/platform/codebases/components/CreateCodebaseBranchDialog";
import { useCodebaseBranchListWatch, useCodebaseWatch, useGitServerWatch } from "../../../hooks/data";

/** Returns a no-op until the codebase is loaded. */
export function useOpenCreateBranchDialog(): () => void {
  const codebase = useCodebaseWatch().query.data;
  const branches = useCodebaseBranchListWatch().data.array;
  const gitServer = useGitServerWatch().query.data;
  const { setDialog } = useDialogContext();

  return React.useCallback(() => {
    if (!codebase) {
      return;
    }

    const configuredDefaultBranch = branches.find((branch) => checkIsDefaultBranch(codebase, branch));
    const { pipelines } = resolveCodebaseBranchDefaults({
      codebase,
      defaultBranch: configuredDefaultBranch,
      gitServer,
    });

    setDialog(CreateCodebaseBranchDialog, {
      codebaseBranches: branches,
      codebase,
      defaultBranch: configuredDefaultBranch ?? branches[0],
      pipelines,
    });
  }, [branches, codebase, gitServer, setDialog]);
}
