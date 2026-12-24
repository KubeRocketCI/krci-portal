import { ButtonWithPermission } from "@/core/components/ButtonWithPermission";
import { usePipelineRunPermissions } from "@/k8s/api/groups/Tekton/PipelineRun";
import { useTriggerTemplateWatchItem } from "@/k8s/api/groups/Tekton/TriggerTemplate";
import { useRunPipelineWithParams } from "@/modules/platform/tekton/hooks/useRunPipelineWithParams";
import { pipelineLabels } from "@my-project/shared";
import { Play } from "lucide-react";
import { usePipelineWatch } from "../../hooks/data";

export const RunPipelineButton = () => {
  const pipelineWatch = usePipelineWatch();
  const pipeline = pipelineWatch.query.data;
  const pipelineRunPermissions = usePipelineRunPermissions();
  const runWithParams = useRunPipelineWithParams();

  const pipelineTriggerTemplateName = pipeline?.metadata?.labels?.[pipelineLabels.triggerTemplate];

  const triggerTemplateWatch = useTriggerTemplateWatchItem({
    name: pipelineTriggerTemplateName,
    namespace: pipeline?.metadata?.namespace,
  });

  const triggerTemplate = triggerTemplateWatch.query.data;

  const handleClick = () => {
    if (!pipeline) {
      return;
    }

    runWithParams(triggerTemplate, pipeline);
  };

  return (
    <ButtonWithPermission
      ButtonProps={{
        variant: "default",
        size: "sm",
        onClick: handleClick,
      }}
      allowed={pipelineRunPermissions.data.create.allowed}
      reason={pipelineRunPermissions.data.create.reason}
    >
      <Play size={16} /> Run with params
    </ButtonWithPermission>
  );
};
