import { hasGitServerSecretRefField, K8sApiError, k8sGitServerConfig, z } from "@my-project/shared";
import { protectedProcedure } from "../../../../../procedures/protected/index.js";
import { K8sClient } from "../../../../../clients/k8s/index.js";
import { rethrowOrHandleK8sError } from "../../../utils/handleK8sError/index.js";

const NO_SCHEMA_STATUS_CODES = [403, 404];

export const k8sGitServerSecretRefSupportProcedure = protectedProcedure
  .input(z.object({ clusterName: z.string() }))
  .query(async ({ ctx }) => {
    try {
      const document = await new K8sClient(ctx.session).fetchOpenApiV3Document(
        k8sGitServerConfig.group,
        k8sGitServerConfig.version
      );

      return { secretRef: hasGitServerSecretRefField(document) };
    } catch (error) {
      if (error instanceof K8sApiError && NO_SCHEMA_STATUS_CODES.includes(error.statusCode)) {
        return { secretRef: false };
      }

      // No answer for a transient fault: the browser caches an answer and does not cache an error.
      rethrowOrHandleK8sError(error);
    }
  });
