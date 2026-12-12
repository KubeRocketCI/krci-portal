import type { Codebase } from "@my-project/shared";
import { K8sClient } from "../../clients/k8s/index.js";
import { withAccess } from "../pipelineRun/apiErrors.js";
import { getCodebase } from "../pipelineRun/lookup.js";

export function readProject(
  k8sClient: Pick<K8sClient, "getResource">,
  namespace: string,
  project: string
): Promise<Codebase> {
  return withAccess("Projects", "get", namespace, () => getCodebase(k8sClient, namespace, project));
}
