import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { Codebase, CodebaseBranch, GitServer } from "@my-project/shared";
import { CreateCodebaseBranchDialog } from "@/modules/platform/codebases/components/CreateCodebaseBranchDialog";
import { useOpenCreateBranchDialog } from "./useOpenCreateBranchDialog";

const setDialog = vi.fn();
const dataMocks = vi.hoisted(() => ({
  codebase: undefined as Codebase | undefined,
  branches: [] as CodebaseBranch[],
  gitServer: undefined as GitServer | undefined,
}));

vi.mock("@/modules/platform/codebases/components/CreateCodebaseBranchDialog", () => ({
  CreateCodebaseBranchDialog: () => null,
}));

vi.mock("@/core/providers/Dialog/hooks", () => ({
  useDialogContext: () => ({ setDialog }),
}));

vi.mock("../../../hooks/data", () => ({
  useCodebaseWatch: () => ({ query: { data: dataMocks.codebase } }),
  useCodebaseBranchListWatch: () => ({ data: { array: dataMocks.branches } }),
  useGitServerWatch: () => ({ query: { data: dataMocks.gitServer } }),
}));

const branch = (branchName: string, pipelines?: Record<string, string>): CodebaseBranch =>
  ({ metadata: { name: `app-${branchName}` }, spec: { branchName, codebaseName: "app", pipelines } }) as CodebaseBranch;

const codebase = {
  metadata: { name: "app" },
  spec: {
    defaultBranch: "main",
    buildTool: "go",
    framework: "gin",
    type: "application",
    versioning: { type: "default" },
  },
} as Codebase;

const gitServer = { spec: { gitProvider: "gitlab" } } as GitServer;

describe("useOpenCreateBranchDialog", () => {
  beforeEach(() => {
    setDialog.mockReset();
    dataMocks.codebase = codebase;
    dataMocks.branches = [
      branch("feature"),
      branch("main", { review: "review", build: "build", security: "security" }),
    ];
    dataMocks.gitServer = gitServer;
  });

  it("opens the dialog with the configured default branch and its pipeline names", () => {
    const { result } = renderHook(() => useOpenCreateBranchDialog());

    result.current();

    expect(setDialog).toHaveBeenCalledWith(CreateCodebaseBranchDialog, {
      codebaseBranches: dataMocks.branches,
      codebase,
      defaultBranch: dataMocks.branches[1],
      pipelines: { review: "review", build: "build", security: "security" },
    });
  });

  it("derives the Build and Review pipeline names from the Git server and the Project when the default branch has none, and leaves the Security name empty", () => {
    dataMocks.branches = [branch("feature", { build: "other" }), branch("main")];
    const { result } = renderHook(() => useOpenCreateBranchDialog());

    result.current();

    expect(setDialog.mock.calls[0][1].pipelines).toEqual({
      review: "gitlab-go-gin-app-review",
      build: "gitlab-go-gin-app-build-default",
      security: "",
    });
  });

  it("passes no default branch when no Branch has the configured Git branch name", () => {
    dataMocks.branches = [branch("feature", { build: "other" }), branch("develop")];
    const { result } = renderHook(() => useOpenCreateBranchDialog());

    result.current();

    const props = setDialog.mock.calls[0][1];
    expect(props.defaultBranch).toBeUndefined();
    expect(props.pipelines.build).toBe("gitlab-go-gin-app-build-default");
  });

  it("sends empty pipeline names while the Git server is unresolved and the default branch has none", () => {
    dataMocks.gitServer = undefined;
    dataMocks.branches = [branch("main")];
    const { result } = renderHook(() => useOpenCreateBranchDialog());

    result.current();

    expect(setDialog.mock.calls[0][1].pipelines).toEqual({ review: "", build: "", security: "" });
  });

  it("does nothing until the codebase is loaded", () => {
    dataMocks.codebase = undefined;
    const { result } = renderHook(() => useOpenCreateBranchDialog());

    result.current();

    expect(setDialog).not.toHaveBeenCalled();
  });
});
