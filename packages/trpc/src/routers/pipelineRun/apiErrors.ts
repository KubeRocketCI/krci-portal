import { k8sPipelineRunConfig } from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import { K8sClient } from "../../clients/k8s/index.js";
import { publicCause, type AccessVerb } from "../../utils/restErrorReason/index.js";
import { handleK8sError } from "../k8s/utils/handleK8sError/index.js";

function k8sStatusOf(error: TRPCError): number | undefined {
  const cause = error.cause as { source?: unknown; statusCode?: unknown } | undefined;
  return cause?.source === "k8s" && typeof cause.statusCode === "number" ? cause.statusCode : undefined;
}

function hasReason(error: TRPCError): boolean {
  return (error.cause as { reason?: unknown } | undefined)?.reason !== undefined;
}

/**
 * The `source: "k8s"` cause keeps the UI on the page on UNAUTHORIZED: the UI
 * goes to login only for a Portal session fault (`authErrorLink.ts`).
 * `handleK8sError` maps a K8s 401 to FORBIDDEN for the other routes.
 */
export function toApiError(error: unknown): unknown {
  if (!(error instanceof TRPCError) || k8sStatusOf(error) !== 401 || hasReason(error)) return error;
  return new TRPCError({
    code: "UNAUTHORIZED",
    message: error.message,
    cause: publicCause("k8s", "unauthenticated", { token: "invalid" }),
  });
}

function pipelineRunAccessDenied(verb: AccessVerb, namespace: string, message: string): TRPCError {
  return new TRPCError({
    code: "FORBIDDEN",
    message,
    cause: publicCause("k8s", "permission_denied", { verb, namespace }),
  });
}

export async function withPipelineRunAccess<T>(
  verb: AccessVerb,
  namespace: string,
  call: () => Promise<T>
): Promise<T> {
  try {
    return await call();
  } catch (raw) {
    const error = raw instanceof TRPCError ? raw : handleK8sError(raw);
    if (k8sStatusOf(error) === 403) {
      throw pipelineRunAccessDenied(verb, namespace, error.message);
    }
    throw error;
  }
}

export async function assertPipelineRunAccess(
  k8sClient: K8sClient,
  verb: AccessVerb,
  namespace: string
): Promise<void> {
  let allowed: boolean | undefined;
  try {
    allowed = await k8sClient.checkSelfSubjectAccess({
      verb,
      group: k8sPipelineRunConfig.group,
      version: k8sPipelineRunConfig.version,
      resource: k8sPipelineRunConfig.pluralName,
      namespace,
    });
  } catch (error) {
    const fault = handleK8sError(error);
    // The review only advises: a K8s answer other than 401 lets the create check access.
    const status = k8sStatusOf(fault);
    if (status !== undefined && status !== 401) return;
    throw fault;
  }

  if (allowed === false) {
    throw pipelineRunAccessDenied(verb, namespace, `cannot ${verb} PipelineRuns in namespace '${namespace}'`);
  }
}
