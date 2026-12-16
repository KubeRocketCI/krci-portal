import { createCodebaseBranchDraftObject } from "@my-project/shared";
import type { CreateCodebaseBranchFormValues } from "../types";

export const createBranchDraftFromFormValues = (codebaseName: string, formValues: CreateCodebaseBranchFormValues) =>
  createCodebaseBranchDraftObject({
    branchName: formValues.branchName,
    releaseBranchName: formValues.releaseBranchName,
    fromCommit: formValues.fromCommit,
    release: formValues.release,
    codebase: codebaseName,
    pipelines: {
      build: formValues.buildPipeline,
      review: formValues.reviewPipeline,
      ...(formValues.securityPipeline && { security: formValues.securityPipeline }),
    },
    version: formValues.version,
  });
