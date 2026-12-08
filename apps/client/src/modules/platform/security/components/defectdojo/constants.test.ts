import { describe, expect, it } from "vitest";
import { ENTITY_ICON } from "@/k8s/constants/entity-icons";
import { LEVEL_META } from "./constants";

describe("LEVEL_META icons", () => {
  it("draws Runtime with the icon of the Environment on the Deployments page", () => {
    expect(LEVEL_META.runtime.icon).toBe(ENTITY_ICON.stage);
  });
});
