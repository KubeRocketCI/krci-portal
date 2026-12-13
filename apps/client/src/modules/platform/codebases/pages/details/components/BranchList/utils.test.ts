import { describe, expect, it } from "vitest";
import type { CodebaseBranch } from "@my-project/shared";
import { getStaleBranchMessage } from "./utils";

const branch = (conditions: unknown[]): CodebaseBranch =>
  ({
    metadata: { name: "my-app-feature", labels: { "app.edp.epam.com/stale": "true" } },
    spec: { branchName: "feature", codebaseName: "my-app" },
    status: { status: "created", conditions },
  }) as unknown as CodebaseBranch;

describe("getStaleBranchMessage", () => {
  it("gives the message of the Stale condition", () => {
    const retained = "Branch was not found in the git repository; retained because it is used by CDPipeline demo";

    expect(getStaleBranchMessage(branch([{ type: "Stale", status: "True", message: retained }]))).toBe(retained);
  });

  it("gives the text of the operator for a Branch with no Stale condition or an empty message", () => {
    expect(getStaleBranchMessage(branch([]))).toBe("Branch was not found in the git repository");
    expect(getStaleBranchMessage(branch([{ type: "Stale", status: "True", message: "" }]))).toBe(
      "Branch was not found in the git repository"
    );
  });
});
