// Shared across the Stage CR name, the PipelineRun `cdstage` label, and the per-stage ConfigMap name.
export const getStageResourceName = (cdPipeline: string, stage: string) => `${cdPipeline}-${stage}`;

/** `undefined`: `resourceName` is not a Stage resource name of `cdPipeline`. */
export const getStageNameOfResource = (cdPipeline: string, resourceName: string): string | undefined => {
  const prefix = getStageResourceName(cdPipeline, "");
  return resourceName.startsWith(prefix) && resourceName.length > prefix.length
    ? resourceName.slice(prefix.length)
    : undefined;
};
