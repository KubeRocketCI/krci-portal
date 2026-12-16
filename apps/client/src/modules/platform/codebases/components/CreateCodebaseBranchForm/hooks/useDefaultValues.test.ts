import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Codebase, CodebaseBranch } from "@my-project/shared";
import { useDefaultValues } from "./useDefaultValues";

const codebase = (versioning: string, defaultBranch = "main") =>
  ({ spec: { defaultBranch, versioning: { type: versioning } } }) as unknown as Codebase;

const branch = (spec: Record<string, unknown>) =>
  ({ spec: { branchName: "main", ...spec } }) as unknown as CodebaseBranch;

const pipelines = { review: "r", build: "b", security: "s" };

describe("useDefaultValues", () => {
  it("starts from the Git branch name of the Default Branch of the Project", () => {
    const { result } = renderHook(() =>
      useDefaultValues({ codebase: codebase("default", "trunk"), defaultBranch: undefined as never, pipelines })
    );

    expect(result.current).toMatchObject({ fromCommit: "trunk", fromType: "branch", release: false });
  });

  it("holds the pipelines it is given", () => {
    const { result } = renderHook(() =>
      useDefaultValues({ codebase: codebase("default"), defaultBranch: branch({}), pipelines })
    );

    expect(result.current).toMatchObject({ reviewPipeline: "r", buildPipeline: "b", securityPipeline: "s" });
  });

  it("copies the version of the Default Branch for a KRCI versioning Project, and splits it for the release fields", () => {
    const { result } = renderHook(() =>
      useDefaultValues({
        codebase: codebase("edp"),
        defaultBranch: branch({ version: "1.2.0-SNAPSHOT" }),
        pipelines,
      })
    );

    expect(result.current).toMatchObject({
      version: "1.2.0-SNAPSHOT",
      releaseBranchVersionStart: "1.2.0",
      defaultBranchVersionStart: "1.2.0",
    });
  });

  it("sets no version for a Project with the versioning type default", () => {
    const { result } = renderHook(() =>
      useDefaultValues({
        codebase: codebase("default"),
        defaultBranch: branch({ version: "1.2.0-SNAPSHOT" }),
        pipelines,
      })
    );

    expect(result.current.version).toBeUndefined();
  });
});
