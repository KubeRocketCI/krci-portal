import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { PipelineRunFacade, requestFaultLog } from "../../../../facades/pipelineRun/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { pipelineRunReadSchema, type PipelineRunRead } from "../../../../schemas/pipelineRunObject.js";
import { tektonInputSchemas } from "../../../../schemas/tektonInput.js";
import { validationCause } from "../../../../utils/restErrorReason/index.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { toApiError, withPublicMessage } from "../../apiErrors.js";

const getInputSchema = z
  .object({
    name: tektonInputSchemas.k8sSubdomainName,
    namespace: tektonInputSchemas.namespace.describe("Default: the default namespace of the Portal.").optional(),
  })
  .strict();

export const pipelineRunGetProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/pipelineruns/{name}",
      protect: true,
      tags: ["pipelinerun"],
      summary: "Read one PipelineRun with its Tasks, Steps, results and failure cause",
      errorResponses: [400, 401, 403, 404, 500, 503],
    },
  })
  .input(getInputSchema)
  .output(pipelineRunReadSchema)
  .query(async ({ input, ctx }): Promise<PipelineRunRead> => {
    try {
      const namespace = input.namespace ?? defaultNamespace();
      const facade = new PipelineRunFacade(getInitializedK8sClient(ctx), ctx.portalUrl, requestFaultLog(ctx));
      return await facade.read({ namespace, name: input.name });
    } catch (error) {
      const apiError = toApiError(error);
      const publicError = withPublicMessage(apiError);
      if (publicError !== apiError) ctx.req?.log?.info({ err: apiError }, "PipelineRun read refused");
      throw publicError;
    }
  });

function defaultNamespace(): string {
  const namespace = process.env.DEFAULT_CLUSTER_NAMESPACE;
  if (namespace) return namespace;
  throw new TRPCError({
    code: "BAD_REQUEST",
    message: "namespace is required: DEFAULT_CLUSTER_NAMESPACE is not set",
    cause: validationCause("invalid_input", {
      fields: [{ field: "namespace", rule: "is required: the Portal has no default namespace" }],
      more: 0,
    }),
  });
}
