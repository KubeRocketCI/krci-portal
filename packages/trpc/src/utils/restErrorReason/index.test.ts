import { describe, expect, it } from "vitest";
import { REST_ERROR_REASONS, restErrorMessage, toRestErrorReason, validationCause } from "./index.js";

describe("toRestErrorReason", () => {
  it.each(REST_ERROR_REASONS)("maps the public tag %s to itself", (reason) => {
    expect(toRestErrorReason(reason)).toBe(reason);
  });

  it.each([
    "SENTINEL-LEAK",
    "NotFound",
    "Forbidden",
    "project_not_found ",
    "PROJECT_NOT_FOUND",
    "",
    42,
    null,
    undefined,
    {},
    ["project_not_found"],
  ])("rejects %j", (value) => {
    expect(toRestErrorReason(value)).toBeUndefined();
  });

  it.each([
    "codebase_not_found",
    "codebase_branch_not_found",
    "codebase_branch_ambiguous",
    "codebase_branch_not_ready",
  ])("rejects the tag %s of contract version 1", (value) => {
    expect(toRestErrorReason(value)).toBeUndefined();
    expect(REST_ERROR_REASONS).not.toContain(value);
  });
});

describe("restErrorMessage", () => {
  const params = { project: "my-app", branch: "main" };

  it.each([
    [
      "branch_ambiguous",
      "More than one Branch resource of the Project my-app has the Git branch main. " +
        "A platform administrator removes the duplicate.",
    ],
    [
      "branch_exists",
      "The Project my-app has a Branch with the Git branch main. A create needs a Git branch name that no Branch of the Project has.",
    ],
    [
      "branch_not_ready",
      "The Branch main of the Project my-app is not ready. A build can start when the status of the Branch is created.",
    ],
    [
      "branch_stale",
      "The codebase operator did not find the Git branch main in the Git repository of the Project my-app at its last check. " +
        "After a push of the Git branch, a build can start at the next check. A restart of the codebase operator starts a check.",
    ],
  ] as const)("gives the text of %s", (reason, message) => {
    expect(restErrorMessage(reason, params)).toBe(message);
  });

  it("gives the text of deploy_in_progress", () => {
    expect(restErrorMessage("deploy_in_progress", { pipelineRun: "deploy-my-pipe-dev-aaaaa", namespace: "edp" })).toBe(
      "A Deploy run or a Clean run of this Environment is in progress: the PipelineRun deploy-my-pipe-dev-aaaaa in the namespace edp. " +
        "Call again after this PipelineRun ends."
    );
  });

  describe("rerun_superseded", () => {
    const supersededParams = {
      pipelineRun: "build-my-app-main-aaaaa",
      newerPipelineRun: "build-my-app-main-bbbbb",
      namespace: "edp",
      scope: "branch",
    };

    it("names the Source run and the newer run of the Branch", () => {
      expect(restErrorMessage("rerun_superseded", supersededParams)).toBe(
        "A newer Build run of this Branch exists: the PipelineRun build-my-app-main-bbbbb in the namespace edp. " +
          "A Rerun of the PipelineRun build-my-app-main-aaaaa can build an old commit again. " +
          "Start a new build of the Branch, or Rerun the newer PipelineRun."
      );
    });

    it("names the Source run and the newer run of the Environment", () => {
      expect(
        restErrorMessage("rerun_superseded", {
          pipelineRun: "deploy-my-pipe-dev-aaaaa",
          newerPipelineRun: "clean-my-pipe-dev-bbbbb",
          namespace: "edp",
          scope: "environment",
        })
      ).toBe(
        "A newer Deploy run or Clean run of this Environment exists: the PipelineRun clean-my-pipe-dev-bbbbb in the namespace edp. " +
          "A Rerun of the PipelineRun deploy-my-pipe-dev-aaaaa repeats an old request and can undo the newer run. " +
          "Start a new deploy of the Environment, or Rerun the newer PipelineRun."
      );
    });

    it("gives no text for a name that is not a public name, a missing name or an unknown scope", () => {
      expect(
        restErrorMessage("rerun_superseded", { ...supersededParams, newerPipelineRun: "host:8080" })
      ).toBeUndefined();
      expect(
        restErrorMessage("rerun_superseded", { pipelineRun: "a", namespace: "edp", scope: "branch" })
      ).toBeUndefined();
      expect(restErrorMessage("rerun_superseded", { ...supersededParams, scope: "project" })).toBeUndefined();
      const { scope: _scope, ...withoutScope } = supersededParams;
      expect(restErrorMessage("rerun_superseded", withoutScope)).toBeUndefined();
    });
  });
});

describe("validationCause", () => {
  it("tags the reason and its message parameters with the validation source", () => {
    expect(validationCause("build_in_progress", { pipelineRun: "build-main-x1", namespace: "edp" })).toEqual({
      source: "validation",
      reason: "build_in_progress",
      params: { pipelineRun: "build-main-x1", namespace: "edp" },
    });
  });
});
