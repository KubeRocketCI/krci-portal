import { describe, expect, it } from "vitest";
import { createCodebaseBranchSchema } from "./schema";

const baseValues = {
  release: false,
  buildPipeline: "build",
  reviewPipeline: "review",
  branchName: "feature/one",
  fromType: "branch",
  fromCommit: "",
};

const messagesOf = (values: Record<string, unknown>, existingBranchNames: string[] = []) => {
  const result = createCodebaseBranchSchema({ existingBranchNames }).safeParse({ ...baseValues, ...values });
  return result.success ? [] : result.error.issues.map((issue) => ({ path: issue.path[0], message: issue.message }));
};

describe("createCodebaseBranchSchema branch name", () => {
  it("accepts a valid name", () => {
    expect(messagesOf({})).toEqual([]);
  });

  it("asks for a name when it is empty", () => {
    expect(messagesOf({ branchName: "" })).toEqual([{ path: "branchName", message: "Enter branch name" }]);
  });

  it("rejects a name that already exists", () => {
    expect(messagesOf({}, ["feature/one"])).toEqual([
      { path: "branchName", message: 'Branch name "feature/one" already exists' },
    ]);
  });

  it("shows the rule message for a name that starts with a slash", () => {
    expect(messagesOf({ branchName: "/one" })).toEqual([
      { path: "branchName", message: "Branch name cannot start with a slash (/), dot (.), or dash (-)" },
    ]);
  });

  it("shows the rule message for a name with characters that Git refuses", () => {
    expect(messagesOf({ branchName: "a b" })).toEqual([
      { path: "branchName", message: "Branch name contains unsupported characters" },
    ]);
  });

  it("shows the rule message for a start source branch with a bad name", () => {
    expect(messagesOf({ fromType: "branch", fromCommit: "a..b" })).toEqual([
      {
        path: "fromCommit",
        message: "Branch name cannot contain consecutive slashes (/), dots (.), or dashes (-)",
      },
    ]);
  });
});
