import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMockPipelineRun, pipelineType, type CodebaseBranch } from "@my-project/shared";
import { PipelineActionsGroup } from "./index";

const mocks = vi.hoisted(() => ({
  build: vi.fn(),
  triggerCreatePipelineRun: vi.fn(),
  triggerGitLabPipeline: vi.fn(),
  openDialog: vi.fn(),
  ciTool: "tekton",
  defaultBranch: "main",
  create: { allowed: true, reason: "" },
}));

const RUN_TEMPLATE = {
  apiVersion: "tekton.dev/v1",
  kind: "PipelineRun",
  metadata: { generateName: "build-", labels: {} },
  spec: { pipelineRef: { name: "build" }, params: [] },
};

vi.mock("@/modules/platform/codebases/pages/details/hooks/data", () => {
  const watch = (data: unknown) => ({ query: { data, isPending: false } });
  return {
    useCodebaseWatch: () =>
      watch({
        metadata: { name: "my-app", namespace: "edp" },
        spec: {
          ciTool: mocks.ciTool,
          defaultBranch: mocks.defaultBranch,
          gitServer: "github",
          gitUrlPath: "/org/my-app",
          buildTool: "go",
        },
      }),
    useGitServerWatch: () =>
      watch({
        metadata: { name: "github" },
        spec: { gitHost: "github.com", gitProvider: "github", gitUser: "git", sshPort: 22 },
      }),
    useBuildTriggerTemplateWatch: () => watch({ spec: { resourcetemplates: [RUN_TEMPLATE] } }),
    useSecurityTriggerTemplateWatch: () => watch({ spec: { resourcetemplates: [RUN_TEMPLATE] } }),
  };
});

vi.mock("@/k8s/api/groups/Tekton/Pipeline", () => ({
  usePipelineWatchItem: () => ({ query: { data: undefined, isPending: false } }),
}));

vi.mock("@/k8s/api/groups/Tekton/PipelineRun", () => ({
  usePipelineRunCRUD: () => ({ triggerCreatePipelineRun: mocks.triggerCreatePipelineRun }),
  usePipelineRunPermissions: () => ({ data: { create: mocks.create } }),
}));

vi.mock("@/modules/platform/tekton/hooks/useBuildPipelineRun", () => ({
  useBuildPipelineRun: () => ({ build: mocks.build, isPending: false }),
}));

vi.mock("@/k8s/api/integrations/gitlab/hooks/useGitLabPipelineTrigger", () => ({
  useGitLabPipelineTrigger: () => ({ triggerPipeline: mocks.triggerGitLabPipeline, isPending: false }),
}));

vi.mock("@/core/providers/Dialog/hooks", () => ({
  useDialogOpener: () => mocks.openDialog,
}));

vi.mock("@/core/components/EditorYAML", () => ({ default: () => null }));

vi.mock("@/modules/platform/codebases/dialogs/GitLabBuildWithParams", () => ({
  GitLabBuildWithParamsDialog: () => null,
}));

vi.mock("@/k8s/store", () => {
  const state = { clusterName: "main", defaultNamespace: "edp" };
  return { useClusterStore: (selector: (s: typeof state) => unknown) => selector(state) };
});

const BRANCH = {
  apiVersion: "v2.edp.epam.com/v1",
  kind: "CodebaseBranch",
  metadata: { name: "my-app-feature-login", namespace: "edp" },
  spec: {
    branchName: "feature/login",
    codebaseName: "my-app",
    pipelines: { build: "github-go-app-build-default", security: "security" },
  },
  status: { status: "created" },
} as unknown as CodebaseBranch;

const runningBuild = createMockPipelineRun({
  name: "build-my-app-feature-login-x7k2q",
  namespace: "edp",
  pipelineType: pipelineType.build,
  status: "running",
});

describe("PipelineActionsGroup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.ciTool = "tekton";
    mocks.defaultBranch = "main";
    mocks.create = { allowed: true, reason: "" };
  });

  it.each([
    ["tekton", "no reason", ""],
    ["tekton", "a reason", "You cannot create pipelineruns"],
    ["gitlab", "no reason", ""],
  ])(
    "a %s Project: a Caller who cannot create PipelineRuns, with %s, gets a disabled Build and menu",
    async (ciTool, _, reason) => {
      mocks.ciTool = ciTool;
      mocks.create = { allowed: false, reason };
      render(<PipelineActionsGroup codebaseBranch={BRANCH} />);

      const buttons = screen.getAllByRole("button");
      expect(screen.getByRole("button", { name: /build/i })).toBeDisabled();
      expect(buttons[buttons.length - 1]).toBeDisabled();
    }
  );

  const STALE_BRANCH = {
    ...BRANCH,
    status: {
      status: "created",
      conditions: [{ type: "Stale", status: "True", message: "Branch was not found in the git repository" }],
    },
  } as unknown as CodebaseBranch;

  it.each(["tekton", "gitlab"])(
    "a %s Project: a stale Branch gets a disabled Build and menu, with the message of the Stale condition",
    async (ciTool) => {
      mocks.ciTool = ciTool;
      render(<PipelineActionsGroup codebaseBranch={STALE_BRANCH} />);

      const build = screen.getByRole("button", { name: /build/i });
      const buttons = screen.getAllByRole("button");
      expect(build).toBeDisabled();
      expect(buttons[buttons.length - 1]).toBeDisabled();

      await userEvent.hover(build.parentElement!);
      expect((await screen.findAllByText("Branch was not found in the git repository")).length).toBeGreaterThan(0);
    }
  );

  it("the default Branch with the stale mark keeps the Build: the codebase operator does not check it", () => {
    mocks.defaultBranch = "feature/login";
    render(<PipelineActionsGroup codebaseBranch={STALE_BRANCH} />);

    const buttons = screen.getAllByRole("button");
    expect(screen.getByRole("button", { name: /build/i })).toBeEnabled();
    expect(buttons[buttons.length - 1]).toBeEnabled();
  });

  it("the plain Build starts the build through the build procedure with the Project and the Git branch", async () => {
    render(<PipelineActionsGroup codebaseBranch={BRANCH} />);

    await userEvent.click(screen.getByRole("button", { name: /build/i }));

    expect(mocks.build).toHaveBeenCalledWith({ namespace: "edp", project: "my-app", branch: "feature/login" });
    expect(mocks.triggerCreatePipelineRun).not.toHaveBeenCalled();
  });

  it("the plain Build stays clickable while a build runs: the build procedure answers the fault", async () => {
    render(<PipelineActionsGroup codebaseBranch={BRANCH} latestBuildPipelineRun={runningBuild} />);

    const button = screen.getByRole("button", { name: /building/i });
    expect(button).toBeEnabled();
    await userEvent.click(button);

    expect(mocks.build).toHaveBeenCalledOnce();
    const buttons = screen.getAllByRole("button");
    expect(buttons[buttons.length - 1]).toBeDisabled();
  });

  it("Build with params and the security scan keep the browser draft and the create path", async () => {
    render(<PipelineActionsGroup codebaseBranch={BRANCH} />);
    const buttons = screen.getAllByRole("button");

    await userEvent.click(buttons[buttons.length - 1]);
    await userEvent.click(await screen.findByRole("menuitem", { name: /build with params/i }));

    expect(mocks.openDialog).toHaveBeenCalledOnce();
    const { content, onSave } = mocks.openDialog.mock.calls[0][0];
    expect(content.metadata.labels).toMatchObject({ "app.edp.epam.com/pipelinetype": "build" });
    onSave("", content);
    expect(mocks.triggerCreatePipelineRun).toHaveBeenCalledWith({ data: { pipelineRun: content } });

    await userEvent.click(buttons[buttons.length - 1]);
    await userEvent.click(await screen.findByRole("menuitem", { name: /security scan/i }));

    expect(mocks.triggerCreatePipelineRun).toHaveBeenCalledTimes(2);
    expect(mocks.build).not.toHaveBeenCalled();
  });

  it("GitLab CI keeps its pipeline trigger", async () => {
    mocks.ciTool = "gitlab";
    render(<PipelineActionsGroup codebaseBranch={BRANCH} />);

    await userEvent.click(screen.getByRole("button", { name: /build/i }));

    expect(mocks.triggerGitLabPipeline).toHaveBeenCalledWith(
      expect.objectContaining({ gitServer: "github", ref: "feature/login" })
    );
    expect(mocks.build).not.toHaveBeenCalled();
  });
});
