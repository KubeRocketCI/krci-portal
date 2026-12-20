import {
  fetchRepositoryTask,
  isPipelineRunBlocking,
  k8sPipelineRunConfig,
  k8sTaskRunConfig,
  pipelineRunLabels,
  pipelineType,
  taskRunLabels,
  type KubeObjectListBase,
  type PipelineRun,
  type TaskRun,
} from "@my-project/shared";
import type { K8sClient } from "../../clients/k8s/index.js";
import { rethrowOrHandleK8sError } from "../../routers/k8s/utils/handleK8sError/index.js";
import { withAccess } from "../../routers/pipelineRun/apiErrors.js";
import { getResourceOrUndefined, listCompleteOrThrow } from "../../routers/pipelineRun/lookup.js";

export type LiveStoreClient = Pick<K8sClient, "getResource" | "listResource" | "listAllResources">;

/**
 * Caches each `listAllResources` answer or error by resource, namespace, selector and options.
 * Never evicts: one wrapper for each call.
 */
export function withSharedLists(client: LiveStoreClient): LiveStoreClient {
  const lists = new Map<string, ReturnType<LiveStoreClient["listAllResources"]>>();
  return {
    getResource: (...args) => client.getResource(...args),
    listResource: (...args) => client.listResource(...args),
    listAllResources: (config, namespace, labelSelector, options) => {
      const key = JSON.stringify([config.group, config.version, config.pluralName, namespace, labelSelector, options]);
      const shared = lists.get(key) ?? client.listAllResources(config, namespace, labelSelector, options);
      lists.set(key, shared);
      return shared;
    },
  };
}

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
  return withAccess("PipelineRuns", "get", namespace, () =>
    getResourceOrUndefined(
      async () => (await k8sClient.getResource(k8sPipelineRunConfig, name, namespace)) as PipelineRun
    )
  );
}

export function isEnvironmentRunType(type: string | undefined): boolean {
  return type === pipelineType.deploy || type === pipelineType.clean;
}

function listCompleteRuns(
  k8sClient: Pick<K8sClient, "listResource">,
  namespace: string,
  labelSelector: string
): Promise<PipelineRun[]> {
  return withAccess("PipelineRuns", "list", namespace, () =>
    listCompleteOrThrow<PipelineRun>(k8sClient, k8sPipelineRunConfig, namespace, labelSelector)
  );
}

/**
 * A Build run of the Branch resource `codebaseBranchName` that is in progress or cancelling, else `undefined`.
 * List-then-create: two concurrent callers can both pass. Nothing in the platform serialises builds per Branch.
 */
export async function findBuildInProgress(
  k8sClient: Pick<K8sClient, "listResource">,
  namespace: string,
  codebaseBranchName: string
): Promise<PipelineRun | undefined> {
  const runs = await listCompleteRuns(
    k8sClient,
    namespace,
    `${pipelineRunLabels.pipelineType}=${pipelineType.build},${pipelineRunLabels.codebaseBranch}=${codebaseBranchName}`
  );
  return runs.find((run) => isPipelineRunBlocking(run));
}

/** A run that is queued, just created or cancelling has no completion time. */
export async function findEnvironmentRunInProgress(
  k8sClient: Pick<K8sClient, "listResource">,
  namespace: string,
  { cdPipeline, cdStage }: { cdPipeline: string; cdStage: string }
): Promise<PipelineRun | undefined> {
  const runs = await listCompleteRuns(
    k8sClient,
    namespace,
    `${pipelineRunLabels.cdPipeline}=${cdPipeline},${pipelineRunLabels.cdStage}=${cdStage}`
  );
  return runs.find(
    (run) => isEnvironmentRunType(run.metadata.labels?.[pipelineRunLabels.pipelineType]) && !run.status?.completionTime
  );
}

/** A 403 here is not a missing permission: ResourceQuota and admission webhooks also answer 403. */
export async function createLiveRun(
  k8sClient: Pick<K8sClient, "createResource">,
  namespace: string,
  draft: object
): Promise<PipelineRun> {
  return (await k8sClient
    .createResource(k8sPipelineRunConfig, namespace, draft)
    .catch(rethrowOrHandleK8sError)) as PipelineRun;
}

export function isOwnedByRun(taskRun: TaskRun, run: PipelineRun): boolean {
  return (taskRun.metadata.ownerReferences ?? []).some((owner) => owner.uid === run.metadata.uid);
}

/** Includes TaskRuns of a deleted run with the same name: the caller filters them with `isOwnedByRun`. */
export async function listLiveCloneTaskRuns(
  k8sClient: Pick<K8sClient, "listAllResources">,
  namespace: string,
  runNames: readonly string[]
): Promise<TaskRun[]> {
  const list = (await k8sClient.listAllResources(
    k8sTaskRunConfig,
    namespace,
    `${taskRunLabels.pipelineTask}=${fetchRepositoryTask.name},${taskRunLabels.parentPipelineRun} in (${runNames.join(",")})`
  )) as KubeObjectListBase<TaskRun>;
  return list.items ?? [];
}

/**
 * The TaskRuns that `run` owns. The label matches a name, and a TaskRun of a deleted run with the same name
 * stays until garbage collection removes it.
 */
export async function listLiveTaskRuns(
  k8sClient: LiveStoreClient,
  run: PipelineRun,
  pipelineTask?: string
): Promise<TaskRun[]> {
  const namespace = run.metadata.namespace ?? "";
  const runSelector = `${taskRunLabels.parentPipelineRun}=${run.metadata.name}`;
  const taskRuns = await withAccess("TaskRuns", "list", namespace, () =>
    listCompleteOrThrow<TaskRun>(
      k8sClient,
      k8sTaskRunConfig,
      namespace,
      pipelineTask ? `${runSelector},${taskRunLabels.pipelineTask}=${pipelineTask}` : runSelector
    )
  );
  return taskRuns.filter((taskRun) => isOwnedByRun(taskRun, run));
}
