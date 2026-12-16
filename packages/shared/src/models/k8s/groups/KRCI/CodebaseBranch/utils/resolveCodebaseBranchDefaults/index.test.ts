import { describe, expect, it } from "vitest";
import type { Codebase } from "../../../Codebase/types.js";
import type { GitServer } from "../../../GitServer/types.js";
import type { CodebaseBranch } from "../../types.js";
import { resolveCodebaseBranchDefaults } from "./index.js";

const codebase = (versioning: string, defaultBranch = "main") =>
  ({
    spec: { defaultBranch, buildTool: "go", framework: "gin", type: "application", versioning: { type: versioning } },
  }) as unknown as Codebase;

const gitServer = { spec: { gitProvider: "gitlab" } } as unknown as GitServer;

const branch = (spec: Record<string, unknown>) =>
  ({ spec: { branchName: "main", ...spec } }) as unknown as CodebaseBranch;

describe("resolveCodebaseBranchDefaults", () => {
  it("starts from the Git branch name of the Default Branch of the Project", () => {
    const result = resolveCodebaseBranchDefaults({
      codebase: codebase("default", "trunk"),
      defaultBranch: undefined,
      gitServer: undefined,
    });

    expect(result.fromCommit).toBe("trunk");
  });

  it("takes the pipelines of the Default Branch", () => {
    const result = resolveCodebaseBranchDefaults({
      codebase: codebase("default"),
      defaultBranch: branch({ pipelines: { build: "b", review: "r", security: "s" } }),
      gitServer: undefined,
    });

    expect(result.pipelines).toEqual({ build: "b", review: "r", security: "s" });
  });

  it("derives the Build and Review pipelines the Default Branch has not from the Git server and the Project", () => {
    const result = resolveCodebaseBranchDefaults({
      codebase: codebase("edp"),
      defaultBranch: branch({ pipelines: { build: "b" } }),
      gitServer,
    });

    expect(result.pipelines).toEqual({ build: "b", review: "gitlab-go-gin-app-review", security: "" });
  });

  it.each([undefined, null, {}])(
    "derives the Build and Review pipelines, and no Security pipeline, for a Default Branch with the pipelines %j",
    (pipelines) => {
      const result = resolveCodebaseBranchDefaults({
        codebase: codebase("default"),
        defaultBranch: branch({ pipelines }),
        gitServer,
      });

      expect(result.pipelines).toEqual({
        build: "gitlab-go-gin-app-build-default",
        review: "gitlab-go-gin-app-review",
        security: "",
      });
    }
  );

  it("gives no Security pipeline for a Project that has no Default Branch", () => {
    const result = resolveCodebaseBranchDefaults({
      codebase: codebase("edp"),
      defaultBranch: undefined,
      gitServer,
    });

    expect(result.pipelines.security).toBe("");
  });

  it("gives empty names for the pipelines it cannot derive", () => {
    const result = resolveCodebaseBranchDefaults({
      codebase: codebase("edp"),
      defaultBranch: undefined,
      gitServer: undefined,
    });

    expect(result.pipelines).toEqual({ build: "", review: "", security: "" });
  });

  it.each(["edp", "semver"])("gives the Default Branch version with no Git branch name, versioning type %s", (type) => {
    const result = resolveCodebaseBranchDefaults({
      codebase: codebase(type),
      defaultBranch: branch({ version: "1.2.3-SNAPSHOT" }),
      gitServer: undefined,
    });

    expect(result.version).toBe("1.2.3-SNAPSHOT");
  });

  it.each(["edp", "semver"])(
    "puts the Git branch name before the postfix of the Default Branch version for the versioning type %s",
    (type) => {
      const result = resolveCodebaseBranchDefaults({
        codebase: codebase(type),
        defaultBranch: branch({ version: "1.2.3-SNAPSHOT" }),
        gitServer: undefined,
        branchName: "feature/login",
      });

      expect(result.version).toBe("1.2.3-feature/login-SNAPSHOT");
    }
  );

  it("sets no version for the versioning type default", () => {
    const result = resolveCodebaseBranchDefaults({
      codebase: codebase("default"),
      defaultBranch: branch({ version: "1.2.3-SNAPSHOT" }),
      gitServer: undefined,
    });

    expect(result.version).toBeUndefined();
  });

  it.each([undefined, null, ""])("sets no version when the Default Branch has the version %j", (version) => {
    const result = resolveCodebaseBranchDefaults({
      codebase: codebase("edp"),
      defaultBranch: branch({ version }),
      gitServer: undefined,
    });

    expect(result.version).toBeUndefined();
  });

  it("sets no version when the Project has no Default Branch", () => {
    const result = resolveCodebaseBranchDefaults({
      codebase: codebase("edp"),
      defaultBranch: undefined,
      gitServer: undefined,
    });

    expect(result.version).toBeUndefined();
  });
});
