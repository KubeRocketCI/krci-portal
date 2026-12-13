import { handleK8sError } from "../../../utils/handleK8sError/index.js";
import { protectedProcedure } from "../../../../../procedures/protected/index.js";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { K8sApiError } from "@my-project/shared";
import { ERROR_K8S_CLIENT_NOT_INITIALIZED } from "../../../errors/index.js";
import { K8sClient } from "../../../../../clients/k8s/index.js";
import { manifestApiVersionSchema } from "../../../../../schemas/apiGroupVersion.js";

const applyResultSchema = z.object({
  success: z.boolean(),
  kind: z.string().optional(),
  name: z.string().optional(),
  error: z.string().optional(),
});

export type ApplyResult = z.infer<typeof applyResultSchema>;

/** The fields that build the request URL and the result. One malformed manifest fails alone, not the batch. */
const manifestSchema = z
  .object({
    apiVersion: manifestApiVersionSchema,
    kind: z.string().min(1),
    metadata: z.object({ name: z.string().optional(), namespace: z.string().optional() }).passthrough().optional(),
  })
  .passthrough();

const MALFORMED_MANIFEST =
  "Resource needs apiVersion <version> or <group>/<version> and kind; kind, metadata.name and metadata.namespace are strings";

export const k8sApplyYamlProcedure = protectedProcedure
  .input(
    z.object({
      clusterName: z.string(),
      resources: z.array(z.record(z.unknown())),
    })
  )
  .output(z.array(applyResultSchema))
  .mutation(async ({ input, ctx }) => {
    const k8sClient = new K8sClient(ctx.session);

    if (!k8sClient.KubeConfig) {
      throw new TRPCError(ERROR_K8S_CLIENT_NOT_INITIALIZED);
    }

    const results: ApplyResult[] = [];

    for (const resource of input.resources) {
      const manifest = manifestSchema.safeParse(resource);

      if (!manifest.success) {
        results.push({ success: false, error: MALFORMED_MANIFEST });
        continue;
      }

      const {
        apiVersion: { group, version },
        kind,
        metadata,
      } = manifest.data;

      try {
        const { pluralName, namespaced } = await k8sClient.discoverResource({ group, version }, kind);

        const namespace = namespaced ? metadata?.namespace : undefined;

        const resourceConfig = {
          apiVersion: group ? `${group}/${version}` : version,
          kind,
          group,
          version,
          singularName: kind.toLowerCase(),
          pluralName,
          clusterScoped: !namespaced,
        };

        try {
          await k8sClient.createResource(resourceConfig, namespace, resource as object);
        } catch (createError) {
          // On 409 Conflict, fetch the existing resource to get its resourceVersion, then replace.
          if (createError instanceof K8sApiError && createError.statusCode === 409 && metadata?.name) {
            const existing = await k8sClient.getResource(resourceConfig, metadata.name, namespace);
            const resourceWithVersion = structuredClone(resource);
            (resourceWithVersion["metadata"] as Record<string, unknown>)["resourceVersion"] =
              existing.metadata.resourceVersion;
            await k8sClient.replaceResource(resourceConfig, metadata.name, namespace, resourceWithVersion as object);
          } else {
            throw createError;
          }
        }

        results.push({ success: true, kind, name: metadata?.name });
      } catch (error) {
        const trpcError = handleK8sError(error);
        results.push({ success: false, kind, name: metadata?.name, error: trpcError.message });
      }
    }

    return results;
  });
