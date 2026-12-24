import { showToast } from "@/core/components/Snackbar";
import type { Pipeline, PipelineRun, TriggerTemplate } from "@my-project/shared";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useRunPipelineWithParams } from "./index";

const { get, openDialog, create } = vi.hoisted(() => ({
  get: vi.fn(),
  openDialog: vi.fn(),
  create: vi.fn(),
}));

vi.mock("@/core/providers/trpc", () => ({
  useTRPCClient: () => ({ k8s: { get: { query: get } } }),
}));
vi.mock("@/core/providers/Dialog/hooks", () => ({ useDialogOpener: () => openDialog }));
vi.mock("@/k8s/api/groups/Tekton/PipelineRun", () => ({
  usePipelineRunCRUD: () => ({ triggerCreatePipelineRun: create }),
}));
vi.mock("@/k8s/store", () => ({
  useClusterStore: (selector: (state: object) => unknown) =>
    selector({ clusterName: "main", defaultNamespace: "krci" }),
}));
vi.mock("@/core/components/Snackbar", () => ({ showToast: vi.fn() }));

const pipeline = {
  metadata: { name: "build", namespace: "krci" },
  spec: { params: [{ name: "git-source-url" }, { name: "CODEBASE_NAME" }] },
} as unknown as Pipeline;

const triggerTemplateWith = (workspace: string, secretName: string) =>
  ({
    spec: {
      resourcetemplates: [
        {
          metadata: { labels: {} },
          spec: {
            params: [
              { name: "git-source-url", value: "$(tt.params.gitrepositoryurl)" },
              { name: "CODEBASE_NAME", value: "$(tt.params.codebase)" },
            ],
            workspaces: [{ name: workspace, secret: { secretName } }],
          },
        },
      ],
    },
  }) as unknown as TriggerTemplate;

const NEW_TEMPLATE = triggerTemplateWith("git-creds", "$(tt.params.gitSecretName)");
const OLD_TEMPLATE = triggerTemplateWith("ssh-creds", "ci-github");

const SSH_SERVER = {
  spec: { gitProvider: "github", gitHost: "github.com", httpsPort: 443, gitUser: "git", nameSshKeySecret: "ci-github" },
};
const HTTPS_SERVER = {
  spec: { gitProvider: "github", gitHost: "github.com", httpsPort: 443, secretRef: { name: "github-app" } },
};

let resources: Record<string, unknown>;

const setParam = (pipelineRun: PipelineRun, name: string, value: string) => {
  pipelineRun.spec.params!.find((param) => param.name === name)!.value = value;
};

/** `edited` is the manifest at the save: the hook must not change what the user wrote. */
const saveWith = async (triggerTemplate: TriggerTemplate, edit: (pipelineRun: PipelineRun) => void = () => {}) => {
  const { result } = renderHook(() => useRunPipelineWithParams());
  act(() => result.current(triggerTemplate, pipeline));

  const { content, onSave } = openDialog.mock.calls[0][0];
  const edited = structuredClone(content) as PipelineRun;
  edit(edited);

  await act(async () => onSave("", structuredClone(edited)));

  return edited;
};

const createdSpec = () => create.mock.calls[0][0].data.pipelineRun.spec;

describe("useRunPipelineWithParams", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resources = {
      Codebase: { metadata: { name: "app" }, spec: { gitServer: "github", gitUrlPath: "/org/app" } },
      GitServer: SSH_SERVER,
    };
    get.mockImplementation(async ({ resourceConfig }) => resources[resourceConfig.kind]);
  });

  it("edp-tekton 0.30.0: creates the manifest as the user wrote it and reads nothing", async () => {
    const edited = await saveWith(OLD_TEMPLATE);

    expect(get).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledWith({ data: { pipelineRun: edited } });
    expect(createdSpec().workspaces).toEqual([{ name: "ssh-creds", secret: { secretName: "ci-github" } }]);
  });

  it("edp-tekton 0.31.0, GitServer with nameSshKeySecret: its secret and the SSH URL of the Project", async () => {
    await saveWith(NEW_TEMPLATE, (pipelineRun) => setParam(pipelineRun, "CODEBASE_NAME", "app"));

    await waitFor(() => expect(create).toHaveBeenCalledOnce());
    expect(createdSpec().workspaces).toEqual([{ name: "git-creds", secret: { secretName: "ci-github" } }]);
    expect(createdSpec().params).toContainEqual({ name: "git-source-url", value: "git@github.com:org/app" });
    expect(get).toHaveBeenCalledWith(expect.objectContaining({ name: "app", namespace: "krci", clusterName: "main" }));
    expect(get).toHaveBeenCalledWith(expect.objectContaining({ name: "github", namespace: "krci" }));
  });

  it("edp-tekton 0.31.0, GitServer with secretRef: its secret and the HTTPS URL of the Project", async () => {
    resources.GitServer = HTTPS_SERVER;

    await saveWith(NEW_TEMPLATE, (pipelineRun) => setParam(pipelineRun, "CODEBASE_NAME", "app"));

    await waitFor(() => expect(create).toHaveBeenCalledOnce());
    expect(createdSpec().workspaces).toEqual([{ name: "git-creds", secret: { secretName: "github-app" } }]);
    expect(createdSpec().params).toContainEqual({ name: "git-source-url", value: "https://github.com/org/app.git" });
  });

  it("keeps a secret name that the user wrote and reads nothing", async () => {
    await saveWith(NEW_TEMPLATE, (pipelineRun) => {
      pipelineRun.spec.workspaces![0].secret!.secretName = "mine";
    });

    expect(get).not.toHaveBeenCalled();
    expect(createdSpec().workspaces).toEqual([{ name: "git-creds", secret: { secretName: "mine" } }]);
  });

  it.each([
    {
      fault: "no CODEBASE_NAME",
      edit: () => {},
      title: "Set the param CODEBASE_NAME",
    },
    {
      fault: "a Project that cannot be read",
      edit: (pipelineRun: PipelineRun) => {
        setParam(pipelineRun, "CODEBASE_NAME", "ghost");
        get.mockRejectedValue(new Error("not found"));
      },
      title: "Failed to read the Project ghost or its Git server",
    },
    {
      fault: "a clone URL that is not HTTPS with a GitServer with secretRef",
      edit: (pipelineRun: PipelineRun) => {
        resources.GitServer = HTTPS_SERVER;
        setParam(pipelineRun, "CODEBASE_NAME", "app");
        setParam(pipelineRun, "git-source-url", "git@github.com:org/app");
      },
      title: "Set an HTTPS URL in the param git-source-url",
    },
  ])(
    "$fault: an error toast, no run, and the editor opens again with the manifest of the user",
    async ({ edit, title }) => {
      const edited = await saveWith(NEW_TEMPLATE, edit);

      await waitFor(() => expect(openDialog).toHaveBeenCalledTimes(2));
      expect(showToast).toHaveBeenCalledWith(title, "error", expect.anything());
      expect(create).not.toHaveBeenCalled();
      expect(openDialog.mock.calls[1][0].content).toEqual(edited);
    }
  );

  it("a second save of a manifest with a clone URL fault gives the fault again and no run", async () => {
    resources.GitServer = HTTPS_SERVER;
    await saveWith(NEW_TEMPLATE, (pipelineRun) => {
      setParam(pipelineRun, "CODEBASE_NAME", "app");
      setParam(pipelineRun, "git-source-url", "git@github.com:org/app");
    });
    await waitFor(() => expect(openDialog).toHaveBeenCalledTimes(2));

    const reopened = openDialog.mock.calls[1][0];
    await act(async () => reopened.onSave("", structuredClone(reopened.content)));

    await waitFor(() => expect(openDialog).toHaveBeenCalledTimes(3));
    expect(showToast).toHaveBeenCalledTimes(2);
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    { manifest: "a manifest with no spec", json: { apiVersion: "tekton.dev/v1", kind: "PipelineRun" } },
    { manifest: "a manifest whose workspaces are not a list", json: { spec: { workspaces: "git-creds" } } },
  ])("$manifest goes to the create call, which reports the Kubernetes fault", async ({ json }) => {
    const { result } = renderHook(() => useRunPipelineWithParams());
    act(() => result.current(NEW_TEMPLATE, pipeline));

    await act(async () => openDialog.mock.calls[0][0].onSave("", json));

    expect(create).toHaveBeenCalledWith({ data: { pipelineRun: json } });
  });
});
