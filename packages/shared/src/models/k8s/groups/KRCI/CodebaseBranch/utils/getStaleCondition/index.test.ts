import { describe, expect, it } from "vitest";
import type { CodebaseBranch } from "../../types.js";
import { getStaleCondition } from "./index.js";

const branch = (overrides: Partial<CodebaseBranch>): CodebaseBranch =>
  ({
    metadata: { name: "app-main", labels: {} },
    spec: { branchName: "main", codebaseName: "app" },
    ...overrides,
  }) as CodebaseBranch;

describe("getStaleCondition", () => {
  it("returns the Stale condition when present", () => {
    const stale = branch({
      status: {
        conditions: [
          { type: "Ready", status: "True" },
          { type: "Stale", status: "True", message: "Branch was not found in the git repository" },
        ],
      },
    } as Partial<CodebaseBranch>);

    expect(getStaleCondition(stale)?.message).toBe("Branch was not found in the git repository");
  });

  it("returns undefined when there is no Stale condition or no status", () => {
    expect(getStaleCondition(branch({}))).toBeUndefined();
    expect(
      getStaleCondition(
        branch({ status: { conditions: [{ type: "Ready", status: "True" }] } } as Partial<CodebaseBranch>)
      )
    ).toBeUndefined();
  });
});
