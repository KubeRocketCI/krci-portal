import type { Stage } from "@my-project/shared";
import { z } from "@my-project/shared";
import { collectionComparator, type CollectionOrder } from "../../utils/collection/index.js";

type OrderedStage = { metadata: { name: string }; spec: Pick<Stage["spec"], "order" | "name"> };

export const ENVIRONMENTS: CollectionOrder<OrderedStage, [number, string]> = {
  collection: "environments",
  // The CRD sets no maximum on `spec.order` or `spec.name`, and no minimum on `spec.order`.
  sortKey: { schema: z.tuple([z.number(), z.string()]), of: ({ spec }) => [spec.order, spec.name] },
};

export function environmentsByDeployment(namespaceStages: readonly Stage[]): Map<string, Stage[]> {
  const groups = new Map<string, Stage[]>();
  // The CRD does not require `spec`; the API server admits a Stage with none.
  const members = namespaceStages.filter((stage) => stage.spec?.cdPipeline).sort(collectionComparator(ENVIRONMENTS));
  for (const stage of members) {
    // Not the `cdPipelineName` label: the operator does not correct a set label.
    const deployment = stage.spec.cdPipeline;
    const group = groups.get(deployment);
    if (group) group.push(stage);
    else groups.set(deployment, [stage]);
  }
  return groups;
}
