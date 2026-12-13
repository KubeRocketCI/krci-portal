import { BUILD_MANAGED_PARAM_NAMES, getBranchBuildBlock } from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createLiveRun, findBuildInProgress } from "../../../../facades/pipelineRun/liveStore.js";
import { toPipelineRunObject } from "../../../../facades/pipelineRun/object.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { optionalNamespaceSchema } from "../../../../schemas/pipelineRunNamespace.js";
import { startOutputSchema, type StartOutput } from "../../../../schemas/pipelineRunStartOutput.js";
import { tektonInputSchemas } from "../../../../schemas/tektonInput.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { mergeDraftParams, projectPipelineRunRow, withGenerateName } from "../../helpers.js";
import { resolveBuildDraft } from "../../resolveBuild.js";
import { validationCause } from "../../../../utils/restErrorReason/index.js";
import type { TRPCContext } from "../../../../context/types.js";
import { assertPipelineRunAccess, toPublicApiError } from "../../apiErrors.js";
import { defaultNamespace } from "../../defaultNamespace.js";

const MANAGED_PARAM_NAMES: ReadonlySet<string> = new Set(BUILD_MANAGED_PARAM_NAMES);

/** Each rule of a custom issue is public text: `invalidInputParams` sends it. */
export const buildInputSchema = z
  .object({
    namespace: optionalNamespaceSchema,
    project: tektonInputSchemas.k8sName.describe("Required unless the deprecated `codebase` is given.").optional(),
    codebase: tektonInputSchemas.k8sName
      .describe("Deprecated alias of `project`. With the two fields, the values must be equal.")
      .openapi({ deprecated: true })
      .optional(),
    branch: tektonInputSchemas.gitBranchName.optional(),
    // Read by CLI pre-validation to reject a managed --param locally.
    params: z
      .record(tektonInputSchemas.paramName, z.string())
      .openapi({ "x-krci-managed-params": [...BUILD_MANAGED_PARAM_NAMES] })
      .optional(),
    dryRun: z.boolean().optional().default(false),
  })
  .strict()
  .superRefine(({ project, codebase }, ctx) => {
    if (project === undefined && codebase === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["project"], params: { rule: "is required" } });
    } else if (project !== undefined && codebase !== undefined && project !== codebase) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["codebase"],
        params: { rule: "must be equal to project when the two are given" },
      });
    }
  })
  .transform(({ project, codebase, ...rest }) => ({ ...rest, project: project ?? codebase ?? "" }));

type BuildInput = z.output<typeof buildInputSchema>;

export const pipelineRunBuildProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "POST",
      path: "/v1/pipelineruns/build",
      protect: true,
      tags: ["pipelinerun"],
      summary: "Start a Build run of a Project Branch",
      // Statuses this procedure raises itself; K8s API failures pass through
      // handleK8sError with their own status and are not listed.
      // trpc-to-openapi's POST default omits 404 and 409.
      errorResponses: [400, 401, 403, 404, 409, 500],
    },
  })
  .input(buildInputSchema)
  .output(startOutputSchema)
  .mutation(async ({ input, ctx }): Promise<StartOutput> => {
    try {
      return await build(input, ctx);
    } catch (error) {
      throw toPublicApiError(error, ctx, "PipelineRun build refused");
    }
  });

async function build(input: BuildInput, ctx: TRPCContext): Promise<StartOutput> {
  const { project } = input;

  // Checked before any K8s call. These params are the project identity this
  // verb resolves; an override would build another codebase or branch with
  // no error. `pipelineRun.start` accepts raw params.
  const managedParam = Object.keys(input.params ?? {}).find((name) => MANAGED_PARAM_NAMES.has(name));

  if (managedParam) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `param '${managedParam}' is derived from the codebase and branch and cannot be overridden`,
      cause: validationCause("managed_param_override", { param: managedParam }),
    });
  }

  const namespace = input.namespace ?? defaultNamespace();
  const k8sClient = getInitializedK8sClient(ctx);

  // Runs before the reads: no create access gives permission_denied, not a
  // 403 of a Codebase read. Skipped on a dry run.
  if (!input.dryRun) {
    await assertPipelineRunAccess(k8sClient, "create", namespace);
  }

  const {
    draft: baseDraft,
    codebase,
    codebaseBranch,
  } = await resolveBuildDraft(k8sClient, {
    namespace,
    codebase: project,
    branch: input.branch,
  });

  // The builder sets a client-side random suffix for the UI. Here the apiserver
  // assigns the suffix via generateName, as the webhook TriggerTemplate and
  // `pipelineRun.start` do.
  const draft = mergeDraftParams(
    withGenerateName(baseDraft, `build-${codebaseBranch.metadata.name}-`, namespace),
    input.params
  ) as unknown as Record<string, unknown>;

  // Preconditions gate the create path only: a dry run renders even for a
  // branch that is not ready, stale or already building.
  if (input.dryRun) {
    return {
      kind: "dryRun",
      manifest: draft,
    };
  }

  const buildBlock = getBranchBuildBlock(codebase, codebaseBranch);

  if (buildBlock === "notReady") {
    throw new TRPCError({
      code: "CONFLICT",
      message: `branch '${codebaseBranch.spec.branchName}' of codebase '${project}' is not ready`,
      cause: validationCause("branch_not_ready", { project, branch: codebaseBranch.spec.branchName }),
    });
  }

  if (buildBlock === "stale") {
    throw new TRPCError({
      code: "CONFLICT",
      message: `branch '${codebaseBranch.spec.branchName}' of codebase '${project}' is stale`,
      cause: validationCause("branch_stale", { project, branch: codebaseBranch.spec.branchName }),
    });
  }

  const runInProgress = await findBuildInProgress(k8sClient, namespace, codebaseBranch.metadata.name);

  if (runInProgress) {
    throw new TRPCError({
      code: "CONFLICT",
      message: `a build is already running for branch '${codebaseBranch.spec.branchName}' of codebase '${project}'`,
      cause: validationCause("build_in_progress", { pipelineRun: runInProgress.metadata.name, namespace }),
    });
  }

  const created = await createLiveRun(k8sClient, namespace, draft);

  return {
    kind: "created",
    row: projectPipelineRunRow(created),
    pipelineRun: toPipelineRunObject(created, "live", ctx.portalUrl),
  };
}
