import { pipelineRunLabels, type PipelineRun } from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import type { K8sClient } from "../../../../clients/k8s/index.js";
import type { PipelineRunFacade } from "../../../../facades/pipelineRun/index.js";
import { isEnvironmentRunType } from "../../../../facades/pipelineRun/liveStore.js";
import { validationCause } from "../../../../utils/restErrorReason/index.js";
import { assertEnvironmentAcceptsRun } from "../../environmentGuard.js";
import { isLabelValue } from "../../lookup.js";

interface EnvironmentRerunScope {
  k8sClient: K8sClient;
  facade: Pick<PipelineRunFacade, "findNewerEnvironmentRun">;
  namespace: string;
  source: PipelineRun;
}

export async function assertEnvironmentRerunAllowed({
  k8sClient,
  facade,
  namespace,
  source,
}: EnvironmentRerunScope): Promise<void> {
  const labels = source.metadata.labels;
  const cdPipeline = labels?.[pipelineRunLabels.cdPipeline];
  const cdStage = labels?.[pipelineRunLabels.cdStage];
  if (!isEnvironmentRunType(labels?.[pipelineRunLabels.pipelineType]) || !cdPipeline || !cdStage) return;
  // The values go into a label selector.
  if (!isLabelValue(cdPipeline) || !isLabelValue(cdStage)) return;

  await assertEnvironmentAcceptsRun(k8sClient, { namespace, cdPipeline, cdStage });

  const newer = await facade.findNewerEnvironmentRun(source, { namespace, cdPipeline, cdStage });
  if (newer) {
    throw new TRPCError({
      code: "CONFLICT",
      message: `Run '${newer.metadata.name}' of Environment '${cdStage}' of Deployment '${cdPipeline}' is newer than Source run '${source.metadata.name}'`,
      cause: validationCause("rerun_superseded", {
        pipelineRun: source.metadata.name,
        newerPipelineRun: newer.metadata.name,
        namespace,
        scope: "environment",
      }),
    });
  }
}
