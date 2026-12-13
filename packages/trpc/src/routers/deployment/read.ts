import { k8sCDPipelineConfig, k8sStageConfig, type CDPipeline, type Stage } from "@my-project/shared";
import { K8sClient } from "../../clients/k8s/index.js";
import { withAccess } from "../pipelineRun/apiErrors.js";
import { getResourceOrThrowNotFound, listCompleteOrThrow } from "../pipelineRun/lookup.js";
import { environmentsByDeployment } from "./environments.js";

function readDeployment(
  k8sClient: Pick<K8sClient, "getResource">,
  namespace: string,
  deployment: string
): Promise<CDPipeline> {
  return withAccess("Deployments", "get", namespace, () =>
    getResourceOrThrowNotFound<CDPipeline>(
      () => k8sClient.getResource(k8sCDPipelineConfig, deployment, namespace) as Promise<CDPipeline>,
      `cdpipeline '${deployment}' not found`,
      { reason: "deployment_not_found", params: { deployment, namespace } }
    )
  );
}

/** No label selector: `environmentsByDeployment` groups by `spec.cdPipeline`. */
export function readNamespaceStages(k8sClient: Pick<K8sClient, "listResource">, namespace: string): Promise<Stage[]> {
  return withAccess("Environments", "list", namespace, () =>
    listCompleteOrThrow<Stage>(k8sClient, k8sStageConfig, namespace, "")
  );
}

/** `environments`: the Stages of the Deployment, in the order of `ENVIRONMENTS`. */
export async function readDeploymentEnvironments(
  k8sClient: Pick<K8sClient, "getResource" | "listResource">,
  namespace: string,
  deployment: string
): Promise<{ cdPipeline: CDPipeline; environments: Stage[] }> {
  const cdPipeline = await readDeployment(k8sClient, namespace, deployment);
  const groups = environmentsByDeployment(await readNamespaceStages(k8sClient, namespace));
  return { cdPipeline, environments: groups.get(cdPipeline.metadata.name) ?? [] };
}
