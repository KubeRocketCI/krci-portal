import { z, type PipelineRun } from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import type { K8sClient } from "../../../../clients/k8s/index.js";
import { createLiveRun } from "../../../../facades/pipelineRun/liveStore.js";
import { toPipelineRunObject } from "../../../../facades/pipelineRun/object.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { environmentGetInputSchema } from "../../../../schemas/environment.js";
import { startRunOutputSchema, type StartRunOutput } from "../../../../schemas/pipelineRunStartOutput.js";
import { tektonInputSchemas } from "../../../../schemas/tektonInput.js";
import type { TRPCContext } from "../../../../context/types.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { assertPipelineRunAccess, k8sStatusOf, toPublicApiError } from "../../apiErrors.js";
import { defaultNamespace } from "../../defaultNamespace.js";
import { assertEnvironmentAcceptsRun } from "../../environmentGuard.js";
import { resolveDeployDraft } from "../../resolveDeploy.js";

/** The rule of an image tag of the OCI distribution spec. */
const versionSchema = z
  .string()
  .max(128)
  .regex(/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/);

const MAX_VERSIONS = 500;

/** The builder name ends in four random hex digits: the name can be in use. */
const MAX_CREATE_ATTEMPTS = 3;

export const deployInputSchema = z
  .object({
    ...environmentGetInputSchema.shape,
    versions: z
      .array(
        z
          .object({
            project: tektonInputSchemas.k8sSubdomainName,
            version: versionSchema.describe("A tag of the Version source of the Project in the Environment."),
            customValues: z
              .boolean()
              .optional()
              .describe("No value: the `customValues` of the Project in the projects read of the Environment."),
          })
          .strict()
      )
      .min(1)
      .max(MAX_VERSIONS)
      .superRefine((versions, ctx) => {
        const seen = new Set<string>();
        versions.forEach(({ project }, index) => {
          if (seen.has(project)) {
            ctx.addIssue({
              code: "custom",
              path: [index, "project"],
              message: "duplicate project",
              params: { rule: "names a Project that an earlier item names" },
            });
          }
          seen.add(project);
        });
      })
      .describe("One item for each Project of the Deployment."),
    dryRun: z.boolean().optional().default(false),
  })
  .strict();

type DeployInput = z.output<typeof deployInputSchema>;

export const pipelineRunDeployProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "POST",
      path: "/v1/deployments/{deployment}/environments/{environment}/deploys",
      protect: true,
      tags: ["pipelinerun"],
      summary: "Start a Deploy run of an Environment with one Version for each Project",
      description:
        "Builds the run from the TriggerTemplate of the Environment, as the Portal page does. " +
        "Answers 201 with `kind` `created` and the new run in `pipelineRun`. " +
        "With `dryRun` true nothing is created and the answer is also 201, with `kind` `dryRun` and the rendered `manifest`. " +
        "A dry run skips the create permission check and the check of a Deploy run or a Clean run in progress. " +
        "Rights of the Caller: `get` on Deployments, TriggerTemplates, Versions and Branches; `list` on Environments; " +
        "`list` on Applications when an item has no `customValues`; `create` and `list` on PipelineRuns, except on a dry run.",
      errorResponses: [400, 401, 403, 404, 409, 500],
    },
    successStatus: 201,
  })
  .input(deployInputSchema)
  .output(startRunOutputSchema)
  .mutation(async ({ input, ctx }): Promise<StartRunOutput> => {
    try {
      return await deploy(input, ctx);
    } catch (error) {
      throw toPublicApiError(error, ctx, "PipelineRun deploy refused");
    }
  });

async function createWithFreeName(
  k8sClient: K8sClient,
  namespace: string,
  draft: PipelineRun,
  renamed: () => PipelineRun
): Promise<PipelineRun> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await createLiveRun(k8sClient, namespace, attempt === 1 ? draft : renamed());
    } catch (error) {
      const nameInUse = error instanceof TRPCError && k8sStatusOf(error) === 409;
      if (!nameInUse || attempt === MAX_CREATE_ATTEMPTS) throw error;
    }
  }
}

async function deploy(input: DeployInput, ctx: TRPCContext): Promise<StartRunOutput> {
  const namespace = input.namespace ?? defaultNamespace();
  const k8sClient = getInitializedK8sClient(ctx);

  // Runs before the reads: no create access gives permission_denied, not a 403 of a Deployment read.
  if (!input.dryRun) {
    await assertPipelineRunAccess(k8sClient, "create", namespace);
  }

  const { draft, renamed, cdPipeline, stage } = await resolveDeployDraft(k8sClient, {
    namespace,
    deployment: input.deployment,
    environment: input.environment,
    versions: input.versions,
  });

  if (input.dryRun) {
    return { kind: "dryRun", manifest: draft as unknown as Record<string, unknown> };
  }

  // `cdstage` holds the Stage resource name, as the draft writes it, not the Environment name.
  await assertEnvironmentAcceptsRun(k8sClient, {
    namespace,
    cdPipeline: cdPipeline.metadata.name,
    cdStage: stage.metadata.name,
  });

  const created = await createWithFreeName(k8sClient, namespace, draft, renamed);

  return {
    kind: "created",
    pipelineRun: toPipelineRunObject(created, "live", ctx.portalUrl),
  };
}
