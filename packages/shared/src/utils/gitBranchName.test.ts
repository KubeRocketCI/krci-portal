import { describe, it, expect } from "vitest";
import { GIT_BRANCH_NAME_MAX_LENGTH, validateGitBranchName } from "./gitBranchName.js";

describe("validateGitBranchName", () => {
  it.each(["main", "dev", "feature/EPMDEDP-1-short-description", "release/0.4.3", "release/0.1", "v1_2.x", "ветка/1"])(
    "accepts %s",
    (name) => {
      expect(validateGitBranchName(name)).toBeNull();
    }
  );

  it("rejects an empty name", () => {
    expect(validateGitBranchName("")).toBe("Branch name must be at least 1 character long");
  });

  it.each([
    ["/feature", "Branch name cannot start with a slash (/), dot (.), or dash (-)"],
    [".feature", "Branch name cannot start with a slash (/), dot (.), or dash (-)"],
    ["-feature", "Branch name cannot start with a slash (/), dot (.), or dash (-)"],
    ["feature/", "Branch name cannot end with a slash (/), dot (.), or dash (-)"],
    ["feature.", "Branch name cannot end with a slash (/), dot (.), or dash (-)"],
    ["feature-", "Branch name cannot end with a slash (/), dot (.), or dash (-)"],
    ["feature//x", "Branch name cannot contain consecutive slashes (/), dots (.), or dashes (-)"],
    ["feature/-x", "Branch name cannot contain consecutive slashes (/), dots (.), or dashes (-)"],
    ["feature..x", "Branch name cannot contain consecutive slashes (/), dots (.), or dashes (-)"],
  ])("rejects the name %s with a slash, dot or dash in a wrong place", (name, message) => {
    expect(validateGitBranchName(name)).toBe(message);
  });

  it.each(["a b", "a~b", "a^b", "a:b", "a?b", "a*b", "a[b", "a\\b", "a@{b", "a\tb"])(
    "rejects the name %j with a character that Git refuses",
    (name) => {
      expect(validateGitBranchName(name)).toBe("Branch name contains unsupported characters");
    }
  );

  it("accepts a name of the maximum length", () => {
    expect(validateGitBranchName("a".repeat(GIT_BRANCH_NAME_MAX_LENGTH))).toBeNull();
  });

  it("rejects a name longer than the maximum length", () => {
    expect(validateGitBranchName("a".repeat(GIT_BRANCH_NAME_MAX_LENGTH + 1))).toBe(
      `Branch name must be at most ${GIT_BRANCH_NAME_MAX_LENGTH} characters long`
    );
  });

  it("reports the first violated rule", () => {
    expect(validateGitBranchName("/a b")).toBe("Branch name cannot start with a slash (/), dot (.), or dash (-)");
  });
});
