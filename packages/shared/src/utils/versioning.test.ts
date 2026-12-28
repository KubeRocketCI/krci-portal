import { describe, expect, it } from "vitest";
import {
  getMajorMinorPatchOfVersion,
  createVersioningString,
  getVersionAndPostfixFromVersioningString,
  createReleaseNameString,
  createBranchVersion,
} from "./versioning.js";

describe("getMajorMinorPatchOfVersion", () => {
  it("should parse a standard version string", () => {
    expect(getMajorMinorPatchOfVersion("1.2.3")).toEqual({ major: 1, minor: 2, patch: 3 });
  });

  it("should parse version with zeros", () => {
    expect(getMajorMinorPatchOfVersion("0.0.0")).toEqual({ major: 0, minor: 0, patch: 0 });
  });

  it("should parse large version numbers", () => {
    expect(getMajorMinorPatchOfVersion("10.20.30")).toEqual({ major: 10, minor: 20, patch: 30 });
  });
});

describe("createVersioningString", () => {
  it("should return version only when postfix is empty", () => {
    expect(createVersioningString("1.2.3", "")).toBe("1.2.3");
  });

  it("should return version-postfix when postfix is provided", () => {
    expect(createVersioningString("1.2.3", "SNAPSHOT")).toBe("1.2.3-SNAPSHOT");
  });
});

describe("getVersionAndPostfixFromVersioningString", () => {
  it("should split version and postfix", () => {
    expect(getVersionAndPostfixFromVersioningString("1.2.3-SNAPSHOT")).toEqual({
      version: "1.2.3",
      postfix: "SNAPSHOT",
    });
  });

  it("should handle version without postfix", () => {
    expect(getVersionAndPostfixFromVersioningString("1.2.3")).toEqual({ version: "1.2.3", postfix: "" });
  });

  it("should keep the dashes of the postfix", () => {
    expect(getVersionAndPostfixFromVersioningString("1.2.3-my-suffix")).toEqual({
      version: "1.2.3",
      postfix: "my-suffix",
    });
  });
});

describe("createReleaseNameString", () => {
  it("should create release name from major and minor", () => {
    expect(createReleaseNameString(1, 2)).toBe("release/1.2");
  });

  it("should handle zero values", () => {
    expect(createReleaseNameString(0, 0)).toBe("release/0.0");
  });
});

describe("createBranchVersion", () => {
  it("puts the Git branch name before the postfix of the Default Branch version", () => {
    expect(createBranchVersion("0.1.0", "0.1.0-SNAPSHOT", "feature/login")).toEqual({
      version: "0.1.0-feature/login-SNAPSHOT",
      postfix: "feature/login-SNAPSHOT",
    });
  });

  it("takes the given version start, not the start of the Default Branch version", () => {
    expect(createBranchVersion("0.2.0", "0.1.0-SNAPSHOT", "dev").version).toBe("0.2.0-dev-SNAPSHOT");
  });

  it("keeps the postfix of the Default Branch version for an empty Git branch name", () => {
    expect(createBranchVersion("0.1.0", "0.1.0-SNAPSHOT", "")).toEqual({
      version: "0.1.0-SNAPSHOT",
      postfix: "SNAPSHOT",
    });
  });

  it("ends with the Git branch name when the Default Branch version has no postfix", () => {
    expect(createBranchVersion("0.1.0", "0.1.0", "dev")).toEqual({ version: "0.1.0-dev", postfix: "dev" });
  });

  it("is the version start for an empty Git branch name and a Default Branch version with no postfix", () => {
    expect(createBranchVersion("0.1.0", "0.1.0", "")).toEqual({ version: "0.1.0", postfix: "" });
  });
});
