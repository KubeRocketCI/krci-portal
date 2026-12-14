import { describe, expect, it } from "vitest";
import { codebaseBranchLabels } from "../../labels.js";
import { getBranchProject } from "./index.js";

function branch(codebaseName: string | undefined, label: string | undefined) {
  const labels: Record<string, string> = label === undefined ? {} : { [codebaseBranchLabels.codebase]: label };
  return { metadata: { labels }, spec: { codebaseName } };
}

describe("getBranchProject", () => {
  it("is spec.codebaseName when the label names the same Project", () => {
    expect(getBranchProject(branch("demo-app", "demo-app"))).toBe("demo-app");
  });

  it.each([
    ["the label names another Project", branch("demo-app", "other-app")],
    ["the label is missing: the operator has not reconciled the Branch", branch("demo-app", undefined)],
    ["spec.codebaseName is missing", branch(undefined, "demo-app")],
    ["the Branch has no metadata", { spec: { codebaseName: "demo-app" } }],
  ])("is null when %s", (_, codebaseBranch) => {
    expect(getBranchProject(codebaseBranch)).toBeNull();
  });
});
