import { describe, it, expect } from "vitest";
import { getGitBranchNameViolation, GIT_BRANCH_NAME_MAX_LENGTH, validateGitBranchName } from "./gitBranchName.js";

describe("validateGitBranchName", () => {
  it.each(["main", "dev", "feature/short-description", "release/0.4.3", "release/0.1", "v1_2.x", "ветка/1"])(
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

describe("getGitBranchNameViolation", () => {
  it.each(["main", "feature/EPMDEDP-1-short-description", "release/0.4.3"])("gives null for %s", (name) => {
    expect(getGitBranchNameViolation(name)).toBeNull();
  });

  it.each([
    ["", "must have 1 or more characters"],
    ["/feature", "cannot start with a slash, a dot or a dash"],
    ["feature.", "cannot end with a slash, a dot or a dash"],
    ["feature//x", "cannot have two characters of slash, dot or dash in a row"],
    ["a b", "has a character that is not supported"],
    ["a".repeat(GIT_BRANCH_NAME_MAX_LENGTH + 1), `must have ${GIT_BRANCH_NAME_MAX_LENGTH} or fewer characters`],
  ])("gives the plain rule of the first violated rule for %j", (name, rule) => {
    expect(getGitBranchNameViolation(name)?.rule).toBe(rule);
  });

  it("gives the message that validateGitBranchName gives", () => {
    expect(getGitBranchNameViolation("/a")?.message).toBe(validateGitBranchName("/a"));
  });

  it.each(["", "/a", "a/", "a//b", "a b", "a".repeat(GIT_BRANCH_NAME_MAX_LENGTH + 1)])(
    "gives a rule of letters, digits, spaces and the signs , : . + _ - for %j",
    (name) => {
      expect(getGitBranchNameViolation(name)?.rule).toMatch(/^[A-Za-z0-9 ,:.+_-]+$/);
    }
  );
});
