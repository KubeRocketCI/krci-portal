import { k8sStageConfig, stageLabels, type PipelineEnvironmentsInput } from "@my-project/shared";
import type { CustomSession } from "../../../context/types.js";
import { createLabelSelectorString } from "../../k8s/utils/createLabelSelectorString/index.js";
import { readAsUser, type FindingsKubeReader } from "../kube.js";
import { toPlatformStages, type PlatformStage } from "../platformFindings/facts.js";

/** The Stages of a CDPipeline as its page lists them: by the label that names the CDPipeline. */
export async function readPipelineStages(
  reader: FindingsKubeReader,
  { namespace, cdPipeline }: PipelineEnvironmentsInput
): Promise<PlatformStage[]> {
  const { items } = await reader.listResource(
    k8sStageConfig,
    namespace,
    createLabelSelectorString({ [stageLabels.cdPipeline]: cdPipeline })
  );
  return toPlatformStages(items);
}

/** A user who cannot list the Stages gets the Kubernetes error, as on the page. */
export function loadPipelineStages(session: CustomSession, input: PipelineEnvironmentsInput): Promise<PlatformStage[]> {
  return readAsUser(session, (reader) => readPipelineStages(reader, input));
}
