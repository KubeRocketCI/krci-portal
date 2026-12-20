import { z } from "@my-project/shared";
import { PipelineRunFacade, requestFaultLog } from "../../../../facades/pipelineRun/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { optionalNamespaceSchema } from "../../../../schemas/pipelineRunNamespace.js";
import {
  pipelineRunGetOutputSchema,
  pipelineRunReadSchema,
  pipelineRunViewSchema,
  type PipelineRunBasic,
  type PipelineRunRead,
} from "../../../../schemas/pipelineRunObject.js";
import { tektonInputSchemas } from "../../../../schemas/tektonInput.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { toPublicApiError } from "../../apiErrors.js";
import { defaultNamespace } from "../../defaultNamespace.js";

const getInputSchema = z
  .object({
    name: tektonInputSchemas.k8sSubdomainName,
    namespace: optionalNamespaceSchema,
    view: pipelineRunViewSchema,
  })
  .strict();

export const pipelineRunGetProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/pipelineruns/{name}",
      protect: true,
      tags: ["pipelinerun"],
      summary: "Read one PipelineRun",
      description:
        "`view=full` (default): the PipelineRun with its Tasks, Steps, results and failure cause. " +
        "`view=basic`: the fields of `PipelineRunBasic`.",
      errorResponses: [400, 401, 403, 404, 500, 503],
    },
  })
  .input(getInputSchema)
  .output(pipelineRunGetOutputSchema)
  .query(async ({ input, ctx }): Promise<PipelineRunRead | PipelineRunBasic> => {
    let run: PipelineRunRead | PipelineRunBasic;
    try {
      const namespace = input.namespace ?? defaultNamespace();
      const facade = new PipelineRunFacade(getInitializedK8sClient(ctx), ctx.portalUrl, requestFaultLog(ctx));
      run = await facade.read({ namespace, name: input.name }, input.view);
    } catch (error) {
      throw toPublicApiError(error, ctx, "PipelineRun read refused");
    }
    // The output union accepts a broken full answer as basic.
    return input.view === "full" ? pipelineRunReadSchema.parse(run) : run;
  });
