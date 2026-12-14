import React from "react";
import { useStore } from "@tanstack/react-form";
import { LoadingWrapper } from "@/core/components/misc/LoadingWrapper";
import { usePipelineWatchItem } from "@/k8s/api/groups/Tekton/Pipeline";
import { useTriggerTemplateWatchList } from "@/k8s/api/groups/Tekton/TriggerTemplate";
import { useDialogOpener } from "@/core/providers/Dialog/hooks";
import { PipelineGraphDialog } from "@/modules/platform/tekton/dialogs/PipelineGraph";
import { Button } from "@/core/components/ui/button";
import { Tooltip } from "@/core/components/ui/tooltip";
import { fixedPipelineName, pipelineType, triggerTemplateLabels } from "@my-project/shared";
import { VectorSquare } from "lucide-react";
import { useEditStageForm } from "../../../providers/form/hooks";

export const DeployTemplate: React.FC = () => {
  const form = useEditStageForm();
  const openPipelineGraphDialog = useDialogOpener(PipelineGraphDialog);

  const triggerTemplateListWatch = useTriggerTemplateWatchList();
  const triggerTemplateList = triggerTemplateListWatch.data.array;

  const deployTriggerTemplateList = triggerTemplateList.filter(
    (el) => el.metadata.labels?.[triggerTemplateLabels.pipelineType] === pipelineType.deploy
  );

  const options = React.useMemo(() => {
    if (triggerTemplateListWatch.query.isLoading || !deployTriggerTemplateList.length) {
      return [];
    }
    return deployTriggerTemplateList.map(({ metadata: { name } }) => ({
      label: name,
      value: name,
    }));
  }, [deployTriggerTemplateList, triggerTemplateListWatch.query.isLoading]);

  const fieldValue = useStore(form.store, (state) => state.values.triggerTemplate);

  const templateByName = deployTriggerTemplateList.find((item) => item.metadata.name === fieldValue);

  const pipelineName = fixedPipelineName(templateByName);

  const pipelineWatch = usePipelineWatchItem({ name: pipelineName });

  const pipeline = pipelineWatch.query.data;
  const pipelineIsLoading = pipelineWatch.query.isLoading;

  const tooltipText = React.useMemo(() => {
    if (pipelineIsLoading) return "Loading pipeline template...";
    if (fieldValue && !pipelineName) return "The selected template has no fixed pipeline.";
    if (!pipeline && fieldValue) return "The selected template refers to a non-existent pipeline.";
    if (pipeline && !fieldValue) return "Select pipeline template.";
    if (pipeline && fieldValue) return "View pipeline diagram.";
    return "Select pipeline template.";
  }, [pipelineIsLoading, pipelineName, pipeline, fieldValue]);

  return (
    <form.AppField
      name="triggerTemplate"
      validators={{
        onChange: ({ value }) => (!value ? "Select Deploy Pipeline template" : undefined),
      }}
    >
      {(field) => (
        <field.FormSelect
          label="Deploy Pipeline template"
          tooltipText="Choose a predefined blueprint outlining the deployment process for your application(s)."
          options={options}
          suffix={
            <LoadingWrapper isLoading={pipelineIsLoading} iconProps={{ size: 16 }}>
              <Tooltip title={tooltipText}>
                <div>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="View pipeline diagram"
                    onClick={() => {
                      if (!pipelineName || !pipeline) return;
                      openPipelineGraphDialog({ pipelineName });
                    }}
                    disabled={!pipelineName || !pipeline}
                    className="h-full rounded-tl-none rounded-bl-none"
                  >
                    <VectorSquare size={16} />
                  </Button>
                </div>
              </Tooltip>
            </LoadingWrapper>
          }
        />
      )}
    </form.AppField>
  );
};
