import { describe, expect, it } from "vitest";
import type { Codebase } from "../../../Codebase/types.js";
import type { CodebaseBranch } from "../../types.js";
import { getBranchBuildBlock } from "./index.js";

const codebase = { spec: { defaultBranch: "main" } } as Codebase;

const branch = (name: string, status: string | undefined, stale: boolean): CodebaseBranch =>
  ({
    metadata: { name: `app-${name}`, labels: {} },
    spec: { branchName: name, codebaseName: "app" },
    ...(status === undefined
      ? {}
      : { status: { status, conditions: stale ? [{ type: "Stale", status: "True" }] : [] } }),
  }) as unknown as CodebaseBranch;

describe("getBranchBuildBlock", () => {
  it("gives no block for a created Branch with no stale mark", () => {
    expect(getBranchBuildBlock(codebase, branch("feature", "created", false))).toBeUndefined();
  });

  it("gives notReady for a Branch with no status or a status other than created, also with the stale mark", () => {
    expect(getBranchBuildBlock(codebase, branch("feature", undefined, false))).toBe("notReady");
    expect(getBranchBuildBlock(codebase, branch("feature", "in_progress", true))).toBe("notReady");
    expect(getBranchBuildBlock(codebase, branch("feature", "failed", false))).toBe("notReady");
  });

  it("gives stale for a created Branch with the stale mark", () => {
    expect(getBranchBuildBlock(codebase, branch("feature", "created", true))).toBe("stale");
  });

  it("gives no block for the default Branch with the stale mark", () => {
    expect(getBranchBuildBlock(codebase, branch("main", "created", true))).toBeUndefined();
  });
});
