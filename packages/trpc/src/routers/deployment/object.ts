import type { CDPipeline, Stage } from "@my-project/shared";
import type { DeploymentObject } from "../../schemas/deployment.js";
import { textOrNull } from "../../schemas/nullableText.js";
import { deploymentPageUrl } from "../../utils/portalUrl/index.js";

/** `environments`: the group of the Deployment in `environmentsByDeployment`. */
export function toDeploymentObject(
  cdPipeline: CDPipeline,
  environments: readonly Stage[],
  portalUrl: string
): DeploymentObject {
  const { metadata, spec, status } = cdPipeline;
  const namespace = metadata.namespace ?? "";
  return {
    name: metadata.name,
    namespace,
    description: textOrNull(spec.description),
    projects: spec.applications ?? [],
    environments: environments.map((stage) => stage.spec.name),
    status: textOrNull(status?.status),
    message: textOrNull(status?.detailed_message),
    available: status?.available === true,
    portalUrl: deploymentPageUrl(portalUrl, namespace, metadata.name),
  };
}
