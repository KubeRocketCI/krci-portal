import { TRPCError } from "@trpc/server";
import type { K8sClient } from "../../clients/k8s/index.js";
import { findEnvironmentRunInProgress } from "../../facades/pipelineRun/liveStore.js";
import { validationCause } from "../../utils/restErrorReason/index.js";

interface EnvironmentRunScope {
  namespace: string;
  cdPipeline: string;
  /** The `cdstage` label: the Environment resource name. */
  cdStage: string;
}

export async function assertEnvironmentAcceptsRun(
  k8sClient: Pick<K8sClient, "listResource">,
  { namespace, cdPipeline, cdStage }: EnvironmentRunScope
): Promise<void> {
  const runInProgress = await findEnvironmentRunInProgress(k8sClient, namespace, { cdPipeline, cdStage });

  if (runInProgress) {
    throw new TRPCError({
      code: "CONFLICT",
      message: `a Deploy run or a Clean run is already in progress for Environment '${cdStage}' of Deployment '${cdPipeline}'`,
      cause: validationCause("deploy_in_progress", { pipelineRun: runInProgress.metadata.name, namespace }),
    });
  }
}
