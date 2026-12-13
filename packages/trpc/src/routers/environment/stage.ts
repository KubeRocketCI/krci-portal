import { getStageResourceName, type Stage } from "@my-project/shared";

/** The Environment page and the PipelineRun filter `environment` address the Stage `<deployment>-<name>`. */
export function hasEnvironmentPage({ metadata, spec }: Stage): boolean {
  return metadata.name === getStageResourceName(spec.cdPipeline, spec.name);
}

/** By TriggerTemplate name; null: the TriggerTemplate does not exist or names no fixed Pipeline. */
export type TemplatePipelines = ReadonlyMap<string, string | null>;
