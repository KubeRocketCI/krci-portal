import { k8sPipelineRunConfig, type K8sResourceConfig } from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import { K8sClient } from "../../clients/k8s/index.js";
import type { TRPCContext } from "../../context/types.js";
import { httpStatusPhrase } from "../../utils/httpStatusPhrase/index.js";
import {
  causeReasonOf,
  publicCause,
  restErrorMessage,
  toRestErrorReason,
  type AccessResource,
  type AccessVerb,
} from "../../utils/restErrorReason/index.js";
import { handleK8sError } from "../k8s/utils/handleK8sError/index.js";

function k8sStatusOf(error: TRPCError): number | undefined {
  const cause = error.cause as { source?: unknown; statusCode?: unknown } | undefined;
  return cause?.source === "k8s" && typeof cause.statusCode === "number" ? cause.statusCode : undefined;
}

/**
 * The `source: "k8s"` cause keeps the UI on the page on UNAUTHORIZED: the UI
 * goes to login only for a Portal session fault (`authErrorLink.ts`).
 * `handleK8sError` maps a K8s 401 to FORBIDDEN for the other routes.
 */
export function toApiError(error: unknown): unknown {
  if (!(error instanceof TRPCError) || k8sStatusOf(error) !== 401 || causeReasonOf(error) !== undefined) return error;
  return new TRPCError({
    code: "UNAUTHORIZED",
    message: error.message,
    cause: publicCause("k8s", "unauthenticated", { token: "invalid" }),
  });
}

/**
 * tRPC sends the message of a 4xx error to the client; an upstream message can hold a response body or a URL.
 * A 5xx error stays: `formatError` sends its status phrase, and `logTRPCError` logs its message.
 * Returns `error` itself when the message stays.
 */
export function withPublicMessage(error: unknown): unknown {
  if (!(error instanceof TRPCError)) return error;
  const status = getHTTPStatusCodeFromError(error);
  if (status >= 500) return error;
  const cause = error.cause as { reason?: unknown; params?: unknown } | undefined;
  const reason = toRestErrorReason(cause?.reason);
  const message = (reason && restErrorMessage(reason, cause?.params)) ?? httpStatusPhrase(status);
  if (message === error.message) return error;
  return new TRPCError({ code: error.code, message, cause: error.cause });
}

/** The request log gets the error with its internal message. */
export function toPublicApiError(error: unknown, ctx: Pick<TRPCContext, "req">, logMessage: string): unknown {
  const apiError = toApiError(error);
  const publicError = withPublicMessage(apiError);
  if (publicError !== apiError) ctx.req?.log?.warn({ err: apiError }, logMessage);
  return publicError;
}

function accessDenied(resource: AccessResource, verb: AccessVerb, namespace: string, message: string): TRPCError {
  return new TRPCError({
    code: "FORBIDDEN",
    message,
    cause: publicCause("k8s", "permission_denied", { verb, namespace, resource }),
  });
}

export async function withAccess<T>(
  resource: AccessResource,
  verb: AccessVerb,
  namespace: string,
  call: () => Promise<T>
): Promise<T> {
  try {
    return await call();
  } catch (raw) {
    const error = raw instanceof TRPCError ? raw : handleK8sError(raw);
    if (k8sStatusOf(error) === 403) {
      throw accessDenied(resource, verb, namespace, error.message);
    }
    throw error;
  }
}

/** `permission_denied` for `resource` when the access review of the Caller token says no. */
export async function assertAccess(
  k8sClient: Pick<K8sClient, "checkSelfSubjectAccess">,
  config: Pick<K8sResourceConfig, "group" | "version" | "pluralName">,
  resource: AccessResource,
  verb: AccessVerb,
  namespace: string
): Promise<void> {
  let allowed: boolean | undefined;
  try {
    allowed = await k8sClient.checkSelfSubjectAccess({
      verb,
      group: config.group,
      version: config.version,
      resource: config.pluralName,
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
    throw accessDenied(resource, verb, namespace, `cannot ${verb} ${resource} in namespace '${namespace}'`);
  }
}

export function assertPipelineRunAccess(k8sClient: K8sClient, verb: AccessVerb, namespace: string): Promise<void> {
  return assertAccess(k8sClient, k8sPipelineRunConfig, "PipelineRuns", verb, namespace);
}
