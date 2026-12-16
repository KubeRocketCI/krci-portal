import {
  createPipelineRunDraftFromPipeline,
  k8sPipelineConfig,
  k8sTriggerTemplateConfig,
  type Pipeline,
  type TriggerTemplate,
  z,
} from "@my-project/shared";
import { optionalNamespaceSchema } from "../../../../schemas/pipelineRunNamespace.js";
import { startRunOutputSchema, type StartRunOutput } from "../../../../schemas/pipelineRunStartOutput.js";
import { TRPCError } from "@trpc/server";
import type { TRPCContext } from "../../../../context/types.js";
import { createLiveRun } from "../../../../facades/pipelineRun/liveStore.js";
import { toPipelineRunObject } from "../../../../facades/pipelineRun/object.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { tektonInputSchemas } from "../../../../schemas/tektonInput.js";
import { getTriggerTemplateLabel, prepareStartDraft } from "../../helpers.js";
import { getResourceOrThrowNotFound } from "../../lookup.js";
import { defaultNamespace } from "../../defaultNamespace.js";
import { validationCause } from "../../../../utils/restErrorReason/index.js";
import { assertPipelineRunAccess, toPublicApiError } from "../../apiErrors.js";

const startInputSchema = z
  .object({
    namespace: optionalNamespaceSchema,
    pipeline: tektonInputSchemas.k8sName,
    params: z.record(tektonInputSchemas.paramName, z.string()).optional(),
    labels: z.record(tektonInputSchemas.k8sLabelKey, tektonInputSchemas.k8sLabelValue).optional(),
    dryRun: z.boolean().optional().default(false),
  })
  .strict();

type StartInput = z.output<typeof startInputSchema>;

export const pipelineRunStartProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "POST",
      path: "/v1/pipelineruns",
      protect: true,
      tags: ["pipelinerun"],
      summary: "Start a PipelineRun of a Pipeline",
      description:
        "Answers 201 with `kind` `created` and the new run in `pipelineRun`. " +
        "With `dryRun` true nothing is created and the answer is also 201, with `kind` `dryRun` and the rendered `manifest`.",
      // Statuses this procedure raises itself; K8s API failures pass through
      // handleK8sError with their own status and are not listed.
      // trpc-to-openapi's POST default omits 404.
      errorResponses: [400, 401, 403, 404, 500],
    },
    successStatus: 201,
  })
  .input(startInputSchema)
  .output(startRunOutputSchema)
  .mutation(async ({ input, ctx }): Promise<StartRunOutput> => {
    try {
      return await start(input, ctx);
    } catch (error) {
      throw toPublicApiError(error, ctx, "PipelineRun start refused");
    }
  });

async function start(input: StartInput, ctx: TRPCContext): Promise<StartRunOutput> {
  const namespace = input.namespace ?? defaultNamespace();
  const k8sClient = getInitializedK8sClient(ctx);

  // Runs before the reads and also on a dry run: no create access gives
  // permission_denied, not a 403 of a Pipeline read or a manifest.
  await assertPipelineRunAccess(k8sClient, "create", namespace);

  const pipeline = await getResourceOrThrowNotFound<Pipeline>(
    () => k8sClient.getResource(k8sPipelineConfig, input.pipeline, namespace) as Promise<Pipeline>,
    `pipeline '${input.pipeline}' not found`,
    { reason: "pipeline_not_found", params: { pipeline: input.pipeline, namespace } }
  );

  let triggerTemplate: TriggerTemplate | undefined;
  const ttLabel = getTriggerTemplateLabel(pipeline);
  if (ttLabel) {
    // Defense-in-depth: the apiserver will reject a malformed name, but
    // validating locally turns a typo'd label into a fast BAD_REQUEST instead
    // of a network round-trip with an opaque K8s error.
    const ttLabelCheck = tektonInputSchemas.k8sName.safeParse(ttLabel);
    if (!ttLabelCheck.success) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `pipeline '${input.pipeline}' has malformed TriggerTemplate label`,
        cause: validationCause("malformed_trigger_template_label", { pipeline: input.pipeline }),
      });
    }

    triggerTemplate = await getResourceOrThrowNotFound<TriggerTemplate>(
      () => k8sClient.getResource(k8sTriggerTemplateConfig, ttLabel, namespace) as Promise<TriggerTemplate>,
      `pipeline '${input.pipeline}' references a TriggerTemplate that does not exist`,
      { reason: "trigger_template_not_found", params: { triggerTemplate: ttLabel, namespace } }
    );
  }

  // createPipelineRunDraftFromPipeline always returns a draft: the TT path
  // gracefully falls through to a minimal builder when the TriggerTemplate
  // is missing resourcetemplates.
  const baseDraft = createPipelineRunDraftFromPipeline(triggerTemplate, pipeline);
  const draft = prepareStartDraft(baseDraft, input.pipeline, namespace, input.params, input.labels);

  // Return the resource as an object so transport layers (tRPC + Fastify)
  // serialise it once and consumers don't pay a double-parse tax. The CLI
  // can then re-encode as YAML for `kubectl apply -f -` or pass through as
  // JSON for AI-agent consumers.
  if (input.dryRun) {
    return {
      kind: "dryRun",
      manifest: draft as Record<string, unknown>,
    };
  }

  const created = await createLiveRun(k8sClient, namespace, draft);

  return {
    kind: "created",
    pipelineRun: toPipelineRunObject(created, "live", ctx.portalUrl),
  };
}
