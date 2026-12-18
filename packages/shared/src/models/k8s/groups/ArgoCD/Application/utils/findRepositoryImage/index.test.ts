import { describe, expect, it } from "vitest";
import { findRepositoryImage } from "./index.js";

describe("findRepositoryImage", () => {
  const digest = `sha256:${"a".repeat(64)}`;

  it("gives the first image of the repository, with its tag and its digest", () => {
    expect(
      findRepositoryImage(
        ["registry/edp/other:1.0.0", `registry/edp/app:2.0.0@${digest}`, "registry/edp/app:3.0.0"],
        "registry/edp/app"
      )
    ).toBe(`registry/edp/app:2.0.0@${digest}`);
  });

  it("matches an image with a digest and no tag", () => {
    expect(findRepositoryImage([`registry/edp/app@${digest}`], "registry/edp/app")).toBe(`registry/edp/app@${digest}`);
  });

  it("does not match a repository that has the name as a prefix", () => {
    expect(findRepositoryImage(["registry/edp/app-extra:1.0.0"], "registry/edp/app")).toBeUndefined();
  });

  it("gives undefined for no images", () => {
    expect(findRepositoryImage([], "registry/edp/app")).toBeUndefined();
  });
});
