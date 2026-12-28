import {
  checkIsDefaultBranch,
  getGitBranchNameViolation,
  k8sCodebaseBranchConfig,
  type CodebaseBranch,
} from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { branchCreateInputSchema, branchObjectSchema, type BranchObject } from "../../../../schemas/branch.js";
import { invalidInputError, validationCause } from "../../../../utils/restErrorReason/index.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { assertAccess, toPublicApiError, withAccess } from "../../../pipelineRun/apiErrors.js";
import { defaultNamespace } from "../../../pipelineRun/defaultNamespace.js";
import { listProjectBranches } from "../../../pipelineRun/lookup.js";
import { readProject } from "../../../project/read.js";
import { createBranchDraft } from "../../branchDraft.js";
import { toBranchObject } from "../../object.js";

function branchExistsError(project: string, name: string): TRPCError {
  return new TRPCError({
    code: "CONFLICT",
    message: `branch '${name}' of codebase '${project}' already exists`,
    cause: validationCause("branch_exists", { project, branch: name }),
  });
}

export const branchCreateProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "POST",
      path: "/v1/projects/{project}/branches",
      protect: true,
      tags: ["branch"],
      summary: "Create a Branch of a Project",
      description:
        "Answers 201 with the Branch object. The Branch is not available at once: read it until `available` is true. " +
        "The call does not wait. " +
        "A Git branch name that no Branch of the Project has is created, also when the Git repository already has the Git branch. " +
        "For a Git branch that exists in the Git server, the operator keeps the Git branch as it is and still fails the Branch when `fromCommit` does not resolve. " +
        "The Branch takes the values of the create form of the Portal for each field that the request leaves out: " +
        "the start source, the Build, Review and Security pipelines and the version come from the Default Branch of the Project. " +
        "The Git server and the Project give a Build or Review pipeline name that the Default Branch has not. " +
        "A Build or Review pipeline name that no source gives is a 400 that names each such field. " +
        "The Security pipeline has no input and comes from the Default Branch only: " +
        "when the Default Branch has none, the Branch has no Security pipeline. " +
        "For the versioning types `edp` and `semver`, the version is the version of the Default Branch " +
        "with the Git branch name before its postfix: `0.1.0-SNAPSHOT` gives `0.1.0-<name>-SNAPSHOT`, `0.1.0` gives `0.1.0-<name>`. " +
        "For other versioning types, the Branch has no version. " +
        "The check for a Branch with the same Git branch name and the create are two steps: " +
        "two simultaneous creates of one name can both create a Branch. " +
        "When the codebase operator refuses the second, the answer is 409 `branch_exists`.",
      errorResponses: [400, 401, 403, 404, 409, 500],
    },
    successStatus: 201,
  })
  .input(branchCreateInputSchema)
  .output(branchObjectSchema)
  .mutation(async ({ input, ctx }): Promise<BranchObject> => {
    try {
      const { project, name } = input;
      const namespace = input.namespace ?? defaultNamespace();
      const k8sClient = getInitializedK8sClient(ctx);

      // Before the reads: a Caller without create access gets permission_denied for Branches, not for the Project read.
      await assertAccess(k8sClient, k8sCodebaseBranchConfig, "Branches", "create", namespace);

      const codebase = await readProject(k8sClient, namespace, project);

      const violation = getGitBranchNameViolation(name);
      if (violation) throw invalidInputError("name", violation.rule, violation.message);

      // The Kubernetes verb is `list`: the name of a CodebaseBranch resource is not the Git branch name.
      const branches = await withAccess("Branches", "list", namespace, () =>
        listProjectBranches(k8sClient, namespace, project)
      );
      if (branches.some((branch) => branch.spec.branchName === name)) throw branchExistsError(project, name);

      // The operator resolves a set `fromCommit` and skips the Git create when the Git branch exists.
      const draft = await createBranchDraft(k8sClient, {
        namespace,
        codebase,
        defaultBranch: branches.find((branch) => checkIsDefaultBranch(codebase, branch)),
        input,
      });
      let created: CodebaseBranch;
      try {
        created = await withAccess(
          "Branches",
          "create",
          namespace,
          () => k8sClient.createResource(k8sCodebaseBranchConfig, namespace, draft) as Promise<CodebaseBranch>
        );
      } catch (error) {
        // The validating webhook of edp-codebase-operator refuses a second Branch of one Project and Git branch with a 403.
        if (error instanceof TRPCError && error.code === "FORBIDDEN") {
          const current = await listProjectBranches(k8sClient, namespace, project).catch(() => []);
          if (current.some((branch) => branch.spec.branchName === name)) throw branchExistsError(project, name);
        }
        throw error;
      }

      return toBranchObject(created, codebase, ctx.portalUrl);
    } catch (error) {
      throw toPublicApiError(error, ctx, "Branch create refused");
    }
  });
