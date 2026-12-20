import { describe, expect, it, vi } from "vitest";
import { k8sPipelineRunConfig, k8sTaskRunConfig } from "@my-project/shared";
import { withSharedLists, type LiveStoreClient } from "./liveStore.js";

function clientOf(listAllResources: LiveStoreClient["listAllResources"]) {
  return {
    getResource: vi.fn(async () => ({ get: true })),
    listResource: vi.fn(async () => ({ list: true })),
    listAllResources: vi.fn(listAllResources),
  } as unknown as LiveStoreClient & {
    getResource: ReturnType<typeof vi.fn>;
    listResource: ReturnType<typeof vi.fn>;
    listAllResources: ReturnType<typeof vi.fn>;
  };
}

describe("withSharedLists", () => {
  it("makes one call for the same kind, namespace and selector, also when the calls overlap", async () => {
    const client = clientOf(async () => ({ items: [{}] }) as never);
    const shared = withSharedLists(client);

    const answers = await Promise.all([
      shared.listAllResources(k8sPipelineRunConfig, "edp", "type=build"),
      shared.listAllResources(k8sPipelineRunConfig, "edp", "type=build"),
    ]);
    const later = await shared.listAllResources(k8sPipelineRunConfig, "edp", "type=build");

    expect(client.listAllResources).toHaveBeenCalledTimes(1);
    expect(answers[1]).toBe(answers[0]);
    expect(later).toBe(answers[0]);
  });

  const otherConfig = (over: object) =>
    ({ ...k8sPipelineRunConfig, ...over }) as unknown as typeof k8sPipelineRunConfig;

  it.each<[string, Parameters<LiveStoreClient["listAllResources"]>]>([
    ["kind", [k8sTaskRunConfig, "edp", "type=build"]],
    ["API group", [otherConfig({ group: "other.example" }), "edp", "type=build"]],
    ["API version", [otherConfig({ version: "v1beta1" }), "edp", "type=build"]],
    ["namespace", [k8sPipelineRunConfig, "team-b", "type=build"]],
    ["selector", [k8sPipelineRunConfig, "edp", "type=review"]],
    ["options", [k8sPipelineRunConfig, "edp", "type=build", { pageSize: 5 }]],
  ])("makes a second call for another %s", async (_, args) => {
    const client = clientOf(async () => ({ items: [] }) as never);
    const shared = withSharedLists(client);

    await shared.listAllResources(k8sPipelineRunConfig, "edp", "type=build");
    await shared.listAllResources(...args);

    expect(client.listAllResources).toHaveBeenCalledTimes(2);
  });

  it("gives each caller the error of the one call", async () => {
    const client = clientOf(async () => {
      throw new Error("list failed");
    });
    const shared = withSharedLists(client);

    const settled = await Promise.allSettled([
      shared.listAllResources(k8sPipelineRunConfig, "edp", ""),
      shared.listAllResources(k8sPipelineRunConfig, "edp", ""),
    ]);

    expect(settled.map(({ status }) => status)).toEqual(["rejected", "rejected"]);
    expect(client.listAllResources).toHaveBeenCalledTimes(1);
  });

  it("passes a get and a list through, each time", async () => {
    const client = clientOf(async () => ({ items: [] }) as never);
    const shared = withSharedLists(client);

    await shared.getResource(k8sPipelineRunConfig, "run", "edp");
    await shared.getResource(k8sPipelineRunConfig, "run", "edp");
    await shared.listResource(k8sPipelineRunConfig, "edp", "type=build");
    await shared.listResource(k8sPipelineRunConfig, "edp", "type=build");

    expect(client.getResource).toHaveBeenCalledTimes(2);
    expect(client.listResource).toHaveBeenCalledTimes(2);
  });
});
