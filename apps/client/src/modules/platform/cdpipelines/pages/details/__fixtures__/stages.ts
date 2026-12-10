import { getStageResourceName, stageLabels, type Stage } from "@my-project/shared";
import { RECORDED } from "./seed";

const { namespace, cdPipeline } = RECORDED.input;

/** The Stages of the recording whose namespace is not `<namespace>-<deployment>-<environment>`. */
const RECORDED_NAMESPACES: Readonly<Record<string, string>> = { shadow: "krci-other-dev" };

/** The Stage of an Environment of the recorded Deployment. */
function fixtureStage(name: string, order: number): Stage {
  return {
    apiVersion: "v2.edp.epam.com/v1",
    kind: "Stage",
    metadata: {
      name: getStageResourceName(cdPipeline, name),
      namespace,
      uid: "",
      creationTimestamp: "",
      labels: { [stageLabels.cdPipeline]: cdPipeline },
    },
    spec: {
      cdPipeline,
      clusterName: "in-cluster",
      name,
      namespace: RECORDED_NAMESPACES[name] ?? `${namespace}-${cdPipeline}-${name}`,
      order,
      qualityGates: [{ qualityGateType: "manual", stepName: "approve" }],
      triggerTemplate: "deploy",
      triggerType: order === 0 ? "Auto" : "Manual",
    },
  };
}

/** The Stages of these Environments, in promotion order. */
export const stagesOf = (names: readonly string[]): Stage[] => names.map((name, order) => fixtureStage(name, order));
