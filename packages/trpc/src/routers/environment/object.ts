import type { Stage } from "@my-project/shared";
import type { EnvironmentObject } from "../../schemas/environment.js";
import { textOrNull } from "../../schemas/nullableText.js";
import { environmentPageUrl } from "../../utils/portalUrl/index.js";
import { hasEnvironmentPage, type TemplatePipelines } from "./stage.js";

const pipelineOf = (template: string | undefined, templatePipelines: TemplatePipelines) =>
  (template ? templatePipelines.get(template) : undefined) ?? null;

export function toEnvironmentObject(
  stage: Stage,
  templatePipelines: TemplatePipelines,
  portalUrl: string
): EnvironmentObject {
  const { metadata, spec, status } = stage;
  return {
    name: spec.name,
    deployment: spec.cdPipeline,
    order: spec.order,
    cluster: textOrNull(spec.clusterName),
    namespace: textOrNull(spec.namespace),
    triggerType: textOrNull(spec.triggerType),
    deployPipeline: pipelineOf(spec.triggerTemplate, templatePipelines),
    cleanPipeline: pipelineOf(spec.cleanTemplate, templatePipelines),
    qualityGates: (spec.qualityGates ?? []).map((gate) => ({
      type: gate.qualityGateType,
      name: gate.stepName,
      autotestProject: textOrNull(gate.autotestName),
      autotestBranch: textOrNull(gate.branchName),
    })),
    status: textOrNull(status?.status),
    message: textOrNull(status?.detailed_message),
    available: status?.available === true,
    portalUrl: hasEnvironmentPage(stage)
      ? environmentPageUrl(portalUrl, metadata.namespace ?? "", spec.cdPipeline, spec.name)
      : null,
  };
}
