import EditorYAML from "@/core/components/EditorYAML";
import { showToast } from "@/core/components/Snackbar";
import { useDialogOpener } from "@/core/providers/Dialog/hooks";
import { useTRPCClient } from "@/core/providers/trpc";
import type { RequestError } from "@/core/types/global";
import { usePipelineRunCRUD } from "@/k8s/api/groups/Tekton/PipelineRun";
import { getK8sErrorMessage } from "@/k8s/api/utils/getK8sErrorMessage";
import { useClusterStore } from "@/k8s/store";
import {
  Codebase,
  createPipelineRunDraftFromPipeline,
  getGitSourceProject,
  GIT_SOURCE_PROJECT_PARAM,
  GIT_SOURCE_URL_PARAM,
  GitServer,
  GitSourceFault,
  k8sCodebaseConfig,
  k8sGitServerConfig,
  needsGitServerSecret,
  Pipeline,
  PipelineRun,
  PipelineRunDraft,
  resolveGitServerCloneSource,
  TriggerTemplate,
  withGitServerSource,
} from "@my-project/shared";
import React from "react";
import { useShallow } from "zustand/react/shallow";

class GitSourceError extends Error {
  constructor(
    public readonly title: string,
    description: string
  ) {
    super(description);
  }
}

const FAULTS: Record<GitSourceFault, (project: string) => GitSourceError> = {
  no_secret: (project) =>
    new GitSourceError(
      `The Git server of the Project ${project} has no secret`,
      "A platform administrator sets the secret of the Git server."
    ),
  url_conflict: (project) =>
    new GitSourceError(
      `Set an HTTPS URL in the param ${GIT_SOURCE_URL_PARAM}`,
      `The Git server of the Project ${project} uses HTTPS.`
    ),
};

export function useRunPipelineWithParams() {
  const trpc = useTRPCClient();
  const { clusterName, defaultNamespace } = useClusterStore(
    useShallow((state) => ({ clusterName: state.clusterName, defaultNamespace: state.defaultNamespace }))
  );
  const { triggerCreatePipelineRun } = usePipelineRunCRUD();
  const openEditorDialog = useDialogOpener(EditorYAML);

  const withProjectGitSource = React.useCallback(
    async (pipelineRun: PipelineRun): Promise<PipelineRun> => {
      if (!needsGitServerSecret(pipelineRun)) {
        return pipelineRun;
      }

      const project = getGitSourceProject(pipelineRun);

      if (!project) {
        throw new GitSourceError(
          `Set the param ${GIT_SOURCE_PROJECT_PARAM}`,
          "It names the Project whose Git server gives the Git secret of the run."
        );
      }

      const namespace = pipelineRun.metadata?.namespace || defaultNamespace;
      const read = <T>(resourceConfig: typeof k8sCodebaseConfig | typeof k8sGitServerConfig, name: string) =>
        trpc.k8s.get.query({ resourceConfig, clusterName, namespace, name }) as Promise<T>;

      let codebase: Codebase;
      let gitServer: GitServer;
      try {
        codebase = await read<Codebase>(k8sCodebaseConfig, project);
        gitServer = await read<GitServer>(k8sGitServerConfig, codebase.spec.gitServer);
      } catch (error) {
        throw new GitSourceError(
          `Failed to read the Project ${project} or its Git server`,
          getK8sErrorMessage(error as RequestError)
        );
      }

      const bound = withGitServerSource(pipelineRun, resolveGitServerCloneSource(gitServer, codebase.spec.gitUrlPath));

      if (bound.fault) {
        throw FAULTS[bound.fault](project);
      }

      return bound.run;
    },
    [trpc, clusterName, defaultNamespace]
  );

  return React.useCallback(
    (triggerTemplate: TriggerTemplate | undefined, pipeline: Pipeline) => {
      const openEditor = (content: PipelineRunDraft) =>
        openEditorDialog({
          content,
          onSave: (_yaml, json) => {
            if (json) void save(json as PipelineRun);
          },
        });

      const save = async (pipelineRun: PipelineRun) => {
        let bound: PipelineRun;
        try {
          bound = await withProjectGitSource(pipelineRun);
        } catch (error) {
          if (!(error instanceof GitSourceError)) throw error;

          showToast(error.title, "error", { description: error.message });
          // The editor closes on save.
          openEditor(pipelineRun);
          return;
        }

        triggerCreatePipelineRun({ data: { pipelineRun: bound } });
      };

      openEditor(createPipelineRunDraftFromPipeline(triggerTemplate, pipeline));
    },
    [openEditorDialog, triggerCreatePipelineRun, withProjectGitSource]
  );
}
