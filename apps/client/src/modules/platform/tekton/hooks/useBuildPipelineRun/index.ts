import { useTRPCClient } from "@/core/providers/trpc";
import { useClusterStore } from "@/k8s/store";
import { pipelineRunCreatedToastOptions } from "@/k8s/api/groups/Tekton/PipelineRun/utils/createdToastOptions";
import { useK8sActionMutation } from "@/modules/k8s/hooks/useK8sActionMutation";
import type { RouterOutput } from "@my-project/trpc";
import React from "react";

export interface BuildPipelineRunInput {
  namespace: string;
  project: string;
  /** Git branch name. */
  branch: string;
}

type BuildOutput = RouterOutput["pipelineRun"]["build"];

type CreatedBuild = Extract<BuildOutput, { kind: "created" }>;

/**
 * - `build` resolves to the created run, or to `undefined` after an error toast with the message of the procedure.
 * - No query invalidation: PipelineRun lists and details are watch-driven.
 */
export function useBuildPipelineRun() {
  const trpc = useTRPCClient();
  const clusterName = useClusterStore((state) => state.clusterName);

  const mutation = useK8sActionMutation<BuildPipelineRunInput, CreatedBuild>({
    mutationKey: "build:PipelineRun",
    mutationFn: async ({ namespace, project, branch }) => {
      const output = await trpc.pipelineRun.build.mutate({ namespace, project, branch });
      if (output.kind !== "created") throw new Error("The build procedure created no PipelineRun.");
      return output;
    },
    messages: {
      loading: ({ branch }) => `Starting a build of ${branch}`,
      success: (_, { pipelineRun }) => `PipelineRun ${pipelineRun.name} has been created`,
      error: ({ branch }) => `Failed to start a build of ${branch}`,
    },
    successToastOptions: (_, { pipelineRun }) =>
      pipelineRunCreatedToastOptions({ clusterName, namespace: pipelineRun.namespace, name: pipelineRun.name }),
    invalidationKeys: () => [],
  });

  const { mutateAsync } = mutation;
  const build = React.useCallback(
    (input: BuildPipelineRunInput) => mutateAsync(input).catch(() => undefined),
    [mutateAsync]
  );

  return { build, isPending: mutation.isPending };
}
