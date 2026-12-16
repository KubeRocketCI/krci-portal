import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { Codebase, CodebaseBranch, GitServer } from "@my-project/shared";
import { useDefaultValues } from "@/modules/platform/codebases/components/CreateCodebaseBranchForm/hooks/useDefaultValues";
import type { CreateCodebaseBranchFormValues } from "@/modules/platform/codebases/components/CreateCodebaseBranchForm/types";
import { branchNameVersionFields } from "@/modules/platform/codebases/components/CreateCodebaseBranchForm/utils/branchNameVersionFields";
import { createBranchDraftFromFormValues } from "@/modules/platform/codebases/components/CreateCodebaseBranchForm/utils/createBranchDraftFromFormValues";
import { useOpenCreateBranchDialog } from "./useOpenCreateBranchDialog";

// The same Project, Default Branch and Git server values, and the same expected spec, as the
// "spec of the browser" tests of `apps/server/src/config/openapi.branchCreate.test.ts`.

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

const project = (name: string, versioningType: string) =>
  ({
    metadata: { name },
    spec: {
      defaultBranch: "main",
      buildTool: "go",
      framework: "gin",
      type: "application",
      gitServer: "gitlab",
      versioning: { type: versioningType },
    },
  }) as unknown as Codebase;

const defaultBranch = (projectName: string, spec: { pipelines?: Record<string, string>; version?: string }) =>
  ({
    metadata: { name: `${projectName}-main` },
    spec: { branchName: "main", codebaseName: projectName, fromCommit: "", release: false, ...spec },
  }) as unknown as CodebaseBranch;

const browserSubmit = (): { spec: unknown; labels: unknown } => {
  const opener = renderHook(() => useOpenCreateBranchDialog());
  opener.result.current();
  const props = setDialog.mock.calls[0][1];

  const defaults = renderHook(() =>
    useDefaultValues({ codebase: props.codebase, defaultBranch: props.defaultBranch, pipelines: props.pipelines })
  ).result.current;

  const values = { ...defaults, branchName: "feature/login" } as CreateCodebaseBranchFormValues;
  const draft = createBranchDraftFromFormValues(props.codebase.metadata.name, {
    ...values,
    ...branchNameVersionFields(values, props.defaultBranch?.spec.version),
  });
  return { spec: draft.spec, labels: draft.metadata.labels };
};

describe("Branch create: spec of the browser", () => {
  beforeEach(() => {
    setDialog.mockReset();
    dataMocks.gitServer = { spec: { gitProvider: "gitlab" } } as GitServer;
  });

  it("copies the pipelines of the Default Branch and puts the Git branch name into its version, KRCI versioning", () => {
    dataMocks.codebase = project("ver-app", "edp");
    dataMocks.branches = [
      defaultBranch("ver-app", {
        pipelines: { build: "custom-build", review: "custom-review", security: "custom-security" },
        version: "1.2.0-SNAPSHOT",
      }),
    ];

    expect(browserSubmit()).toEqual({
      spec: {
        branchName: "feature/login",
        codebaseName: "ver-app",
        fromCommit: "main",
        release: false,
        version: "1.2.0-feature/login-SNAPSHOT",
        pipelines: { build: "custom-build", review: "custom-review", security: "custom-security" },
      },
      labels: { "app.edp.epam.com/codebase": "ver-app" },
    });
  });

  it("derives the Build and Review pipelines from the Git server when the Default Branch has none", () => {
    dataMocks.codebase = project("go-app", "default");
    dataMocks.branches = [defaultBranch("go-app", {})];

    expect(browserSubmit()).toEqual({
      spec: {
        branchName: "feature/login",
        codebaseName: "go-app",
        fromCommit: "main",
        release: false,
        pipelines: {
          build: "gitlab-go-gin-app-build-default",
          review: "gitlab-go-gin-app-review",
        },
      },
      labels: { "app.edp.epam.com/codebase": "go-app" },
    });
  });

  it("has no Security pipeline when the Default Branch has Build and Review pipelines only", () => {
    dataMocks.codebase = project("ver-app", "default");
    dataMocks.branches = [defaultBranch("ver-app", { pipelines: { build: "custom-build", review: "custom-review" } })];

    expect(browserSubmit()).toEqual({
      spec: {
        branchName: "feature/login",
        codebaseName: "ver-app",
        fromCommit: "main",
        release: false,
        pipelines: { build: "custom-build", review: "custom-review" },
      },
      labels: { "app.edp.epam.com/codebase": "ver-app" },
    });
  });
});
