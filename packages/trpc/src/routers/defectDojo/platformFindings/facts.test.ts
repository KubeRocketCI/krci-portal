import { describe, expect, it } from "vitest";
import { collectionComparator } from "../../../utils/collection/index.js";
import { ENVIRONMENTS } from "../../deployment/environments.js";
import { makeStage } from "../__fixtures__/testDoubles.js";
import { parseAll, stageSchema } from "../kube.js";
import { toPlatformStages } from "./facts.js";

describe("the Stages of the platform facts", () => {
  it("are ordered by CDPipeline, then by the order and the name of the Stage, by code unit", () => {
    const stages = toPlatformStages([
      makeStage({ cdPipeline: "demo", name: "perf", namespace: "demo-perf", order: 1 }),
      makeStage({ cdPipeline: "demo", name: "QA", namespace: "demo-qa", order: 1 }),
      makeStage({ cdPipeline: "demo", name: "dev", namespace: "demo-dev", order: 0 }),
      makeStage({ cdPipeline: "alpha", name: "dev", namespace: "alpha-dev", order: 0 }),
      makeStage({ cdPipeline: "Zeta", name: "dev", namespace: "zeta-dev", order: 0 }),
    ]);

    expect(stages.map(({ cdPipeline, stage }) => `${cdPipeline}/${stage}`)).toEqual([
      "Zeta/dev",
      "alpha/dev",
      "demo/dev",
      "demo/QA",
      "demo/perf",
    ]);
  });

  it("end the order with the resource name: two Stages with one CDPipeline, order and name", () => {
    const stages = toPlatformStages([
      makeStage({ name: "dev", resourceName: "demo-dev-b", namespace: "demo-dev-b" }),
      makeStage({ name: "dev", resourceName: "demo-dev-a", namespace: "demo-dev-a" }),
    ]);

    expect(stages.map(({ namespace }) => namespace)).toEqual(["demo-dev-a", "demo-dev-b"]);
  });

  it("of one CDPipeline come in the order of the Environment routes", () => {
    const objects = [
      makeStage({ name: "qa", namespace: "demo-qa", order: 2 }),
      makeStage({ name: "QA", resourceName: "demo-qa-upper-b", namespace: "demo-qa-upper-b", order: 2 }),
      makeStage({ name: "perf", namespace: "demo-perf", order: 2 }),
      makeStage({ name: "QA", resourceName: "demo-qa-upper-a", namespace: "demo-qa-upper-a", order: 2 }),
      makeStage({ name: "sandbox", namespace: "demo-sandbox", order: -1 }),
    ];
    const routeOrder = parseAll(stageSchema, objects)
      .sort(collectionComparator(ENVIRONMENTS))
      .map(({ spec }) => spec.namespace);

    expect(toPlatformStages(objects).map(({ namespace }) => namespace)).toEqual(routeOrder);
    expect(routeOrder).toEqual(["demo-sandbox", "demo-qa-upper-a", "demo-qa-upper-b", "demo-perf", "demo-qa"]);
  });
});
