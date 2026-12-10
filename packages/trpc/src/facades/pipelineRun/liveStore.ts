import {
  k8sPipelineRunConfig,
  k8sTaskRunConfig,
  taskRunLabels,
  type KubeObjectListBase,
  type PipelineRun,
  type TaskRun,
} from "@my-project/shared";
import type { K8sClient } from "../../clients/k8s/index.js";
import { withPipelineRunAccess } from "../../routers/pipelineRun/apiErrors.js";
import { getResourceOrUndefined, listCompleteOrThrow } from "../../routers/pipelineRun/lookup.js";

export type LiveStoreClient = Pick<K8sClient, "getResource" | "listResource" | "listAllResources">;

/** Each caller maps the Kubernetes error. */
export async function listLiveRuns(
  k8sClient: Pick<K8sClient, "listAllResources">,
  namespace: string,
  labelSelector: string
): Promise<PipelineRun[]> {
  const list = (await k8sClient.listAllResources(
    k8sPipelineRunConfig,
    namespace,
    labelSelector
  )) as KubeObjectListBase<PipelineRun>;
  return list.items ?? [];
}

/** `undefined` when the cluster has no run of this name. A 403 gives `permission_denied` with the verb `get`. */
export function getLiveRun(
  k8sClient: LiveStoreClient,
  namespace: string,
  name: string
): Promise<PipelineRun | undefined> {
  return withPipelineRunAccess("get", namespace, () =>
    getResourceOrUndefined(
      async () => (await k8sClient.getResource(k8sPipelineRunConfig, name, namespace)) as PipelineRun
    )
  );
}

/**
 * The TaskRuns that `run` owns. The label matches a name, and a TaskRun of a deleted run with the same name
 * stays until garbage collection removes it.
 */
export async function listLiveTaskRuns(k8sClient: LiveStoreClient, run: PipelineRun): Promise<TaskRun[]> {
  const namespace = run.metadata.namespace ?? "";
  const taskRuns = await withPipelineRunAccess(
    "list",
    namespace,
    () =>
      listCompleteOrThrow<TaskRun>(
        k8sClient,
        k8sTaskRunConfig,
        namespace,
        `${taskRunLabels.parentPipelineRun}=${run.metadata.name}`
      ),
    "TaskRuns"
  );
  return taskRuns.filter((taskRun) =>
    (taskRun.metadata.ownerReferences ?? []).some((owner) => owner.uid === run.metadata.uid)
  );
}
