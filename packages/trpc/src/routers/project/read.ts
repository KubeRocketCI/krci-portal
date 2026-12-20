import { k8sCodebaseConfig, type Codebase } from "@my-project/shared";
import { K8sClient, type ResourceLister } from "../../clients/k8s/index.js";
import { withAccess } from "../pipelineRun/apiErrors.js";
import { getCodebase, listCompleteOrThrow } from "../pipelineRun/lookup.js";

export function listProjects(k8sClient: ResourceLister, namespace: string): Promise<Codebase[]> {
  return withAccess("Projects", "list", namespace, () =>
    listCompleteOrThrow<Codebase>(k8sClient, k8sCodebaseConfig, namespace, "")
  );
}

export function readProject(
  k8sClient: Pick<K8sClient, "getResource">,
  namespace: string,
  project: string
): Promise<Codebase> {
  return withAccess("Projects", "get", namespace, () => getCodebase(k8sClient, namespace, project));
}
