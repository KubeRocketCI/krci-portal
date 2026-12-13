import type { TriggerTemplate } from "../../types.js";

/**
 * The Portal creates a deploy or clean run from the first resource template.
 * A Tekton parameter reference (`$(…)`) is resolved for each run: no fixed Pipeline.
 */
export function fixedPipelineName(template: Pick<TriggerTemplate, "spec"> | undefined): string | undefined {
  const name = template?.spec?.resourcetemplates?.[0]?.spec?.pipelineRef?.name;
  return name && !name.includes("$(") ? name : undefined;
}
