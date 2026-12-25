import { TestProviders } from "@/test/utils";
import { gitProvider } from "@my-project/shared";
import type { GitProvider, GitServer } from "@my-project/shared";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CreateGitServerForm } from "./index";

const { manage, secretRefSupport, gitServers } = vi.hoisted(() => ({
  manage: vi.fn(),
  secretRefSupport: vi.fn(),
  gitServers: { current: [] as unknown[] },
}));

vi.mock("@/core/providers/trpc", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTRPCClient: () => ({
    k8s: {
      manageGitServerIntegration: { mutate: manage },
      gitServerSecretRefSupport: { query: secretRefSupport },
    },
  }),
}));

vi.mock("@/k8s/api/groups/KRCI/GitServer", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGitServerWatchList: () => ({ data: { array: gitServers.current }, isLoading: false, error: null }),
}));

const PROVIDERS = Object.values(gitProvider);

/** Each other provider has a Git Server, so the form starts with `provider`. */
const renderForm = async (provider: GitProvider) => {
  gitServers.current = PROVIDERS.filter((other) => other !== provider).map(
    (other) => ({ metadata: { name: other }, spec: { gitProvider: other } }) as GitServer
  );

  render(
    <TestProviders defaultNamespace="krci">
      <CreateGitServerForm onClose={() => {}} />
    </TestProviders>
  );

  await screen.findByPlaceholderText("host-name.com");
};

const sshFields = () => ({
  user: screen.queryByPlaceholderText("git", { exact: true }),
  sshPort: screen.queryByPlaceholderText("Enter SSH port"),
  privateKey: screen.queryByPlaceholderText(/BEGIN OPENSSH PRIVATE KEY/),
});

const expectSshForm = () => {
  const { user, sshPort, privateKey } = sshFields();

  expect(user).toBeInTheDocument();
  expect(sshPort).toBeInTheDocument();
  expect(privateKey).toBeInTheDocument();
  expect(screen.queryByPlaceholderText("Enter secret name")).not.toBeInTheDocument();
};

const expectExistingSecretForm = (secretName: string) => {
  const { user, sshPort, privateKey } = sshFields();

  expect(user).not.toBeInTheDocument();
  expect(sshPort).not.toBeInTheDocument();
  expect(privateKey).not.toBeInTheDocument();
  expect(screen.queryByPlaceholderText("Enter token")).not.toBeInTheDocument();
  expect(screen.getByPlaceholderText("Enter secret name")).toHaveValue(secretName);
};

describe("CreateGitServerForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  describe("on a platform without secretRef", () => {
    beforeEach(() => secretRefSupport.mockResolvedValue({ secretRef: false }));

    it.each(PROVIDERS)("shows only the SSH key form for %s", async (provider) => {
      await renderForm(provider);

      expectSshForm();
      expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    });

    it("sends the SSH payload for GitHub", async () => {
      const user = userEvent.setup();
      manage.mockResolvedValue({ success: true, data: { message: "ok" } });
      await renderForm(gitProvider.github);

      await user.type(screen.getByPlaceholderText("host-name.com"), "github.com");
      await user.type(screen.getByPlaceholderText(/BEGIN OPENSSH PRIVATE KEY/), "private-key");
      await user.type(screen.getByPlaceholderText("Enter token"), "ghp-token");
      await user.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => expect(manage).toHaveBeenCalledOnce());
      expect(manage).toHaveBeenCalledWith({
        clusterName: "in-cluster",
        namespace: "krci",
        mode: "create",
        dirtyFields: { gitServer: true, secret: true },
        gitServer: {
          name: "github",
          gitHost: "github.com",
          gitProvider: "github",
          gitUser: "git",
          nameSshKeySecret: "ci-github",
          sshPort: 22,
          httpsPort: 443,
          skipWebhookSSLVerification: false,
          tektonDisabled: false,
          webhookUrl: undefined,
          currentResource: undefined,
        },
        secret: { gitProvider: "github", sshPrivateKey: "private-key", token: "ghp-token", currentResource: undefined },
      });
    });
  });

  describe("on a platform with secretRef", () => {
    beforeEach(() => secretRefSupport.mockResolvedValue({ secretRef: true }));

    it("shows only the existing secret form for GitHub, with the default secret name", async () => {
      await renderForm(gitProvider.github);

      expectExistingSecretForm("ci-github");
      expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    });

    it("offers the two forms for GitLab, the SSH key first", async () => {
      const user = userEvent.setup();
      await renderForm(gitProvider.gitlab);

      expect(screen.getByRole("radio", { name: "radio-sshKey" })).toBeChecked();
      expect(screen.getByText("Existing secret")).toBeVisible();
      expectSshForm();

      await user.click(screen.getByRole("radio", { name: "radio-existingSecret" }));

      expectExistingSecretForm("ci-gitlab");
    });

    it("saves an existing secret when the hidden SSH port is empty", async () => {
      const user = userEvent.setup();
      manage.mockResolvedValue({ success: true, data: { message: "ok" } });
      await renderForm(gitProvider.gitlab);

      await user.clear(screen.getByPlaceholderText("Enter SSH port"));
      await user.click(screen.getByRole("radio", { name: "radio-existingSecret" }));
      await user.type(screen.getByPlaceholderText("host-name.com"), "gitlab.example.com");
      await user.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => expect(manage).toHaveBeenCalledOnce());
      expect(manage.mock.calls[0][0].gitServer).toMatchObject({ secretRef: { name: "ci-gitlab" } });
    });

    it("refuses an empty SSH port in the SSH key form", async () => {
      const user = userEvent.setup();
      await renderForm(gitProvider.gitlab);

      await user.clear(screen.getByPlaceholderText("Enter SSH port"));
      await user.type(screen.getByPlaceholderText("host-name.com"), "gitlab.example.com");
      await user.type(screen.getByPlaceholderText(/BEGIN OPENSSH PRIVATE KEY/), "private-key");
      await user.type(screen.getByPlaceholderText("Enter token"), "glpat-token");
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(await screen.findByText("Enter an SSH port from 1 to 65535.")).toBeVisible();
      expect(manage).not.toHaveBeenCalled();
    });

    it.each([gitProvider.bitbucket, gitProvider.gerrit])("shows only the SSH key form for %s", async (provider) => {
      await renderForm(provider);

      expectSshForm();
      expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    });

    it("sends secretRef and no secret for GitHub", async () => {
      const user = userEvent.setup();
      manage.mockResolvedValue({ success: true, data: { message: "ok" } });
      await renderForm(gitProvider.github);

      await user.type(screen.getByPlaceholderText("host-name.com"), "github.com");
      await user.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => expect(manage).toHaveBeenCalledOnce());
      expect(manage.mock.calls[0][0]).toStrictEqual({
        clusterName: "in-cluster",
        namespace: "krci",
        mode: "create",
        dirtyFields: { gitServer: true, secret: false },
        gitServer: {
          name: "github",
          gitHost: "github.com",
          gitProvider: "github",
          secretRef: { name: "ci-github" },
          httpsPort: 443,
          skipWebhookSSLVerification: false,
          tektonDisabled: false,
          webhookUrl: undefined,
          currentResource: undefined,
        },
      });
    });

    it("refuses a secret name that is not a Kubernetes name", async () => {
      const user = userEvent.setup();
      await renderForm(gitProvider.github);

      await user.type(screen.getByPlaceholderText("host-name.com"), "github.com");
      await user.clear(screen.getByPlaceholderText("Enter secret name"));
      await user.type(screen.getByPlaceholderText("Enter secret name"), "CI_GitHub");
      await user.click(screen.getByRole("button", { name: "Save" }));

      expect(await screen.findByText("Enter the name of a secret in the namespace of the Git Server.")).toBeVisible();
      expect(manage).not.toHaveBeenCalled();
    });
  });

  it("shows the SSH key form and no error when the secretRef read fails", async () => {
    secretRefSupport.mockRejectedValue(new Error("Forbidden"));

    await renderForm(gitProvider.github);

    expectSshForm();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("reads secretRef again when the form opens after a failed read", async () => {
    secretRefSupport.mockRejectedValueOnce(new Error("Service Unavailable"));
    secretRefSupport.mockResolvedValue({ secretRef: true });
    gitServers.current = [];

    const view = render(
      <TestProviders defaultNamespace="krci">
        <CreateGitServerForm onClose={() => {}} />
      </TestProviders>
    );
    await screen.findByPlaceholderText("host-name.com");
    expectSshForm();

    view.rerender(<TestProviders defaultNamespace="krci">{null}</TestProviders>);
    view.rerender(
      <TestProviders defaultNamespace="krci">
        <CreateGitServerForm onClose={() => {}} />
      </TestProviders>
    );

    expect(await screen.findByPlaceholderText("Enter secret name")).toHaveValue("ci-github");
  });

  it("shows no field before the secretRef read ends", async () => {
    secretRefSupport.mockReturnValue(new Promise(() => {}));
    gitServers.current = [];

    render(
      <TestProviders defaultNamespace="krci">
        <CreateGitServerForm onClose={() => {}} />
      </TestProviders>
    );

    await waitFor(() => expect(secretRefSupport).toHaveBeenCalled());
    expect(screen.queryByPlaceholderText("host-name.com")).not.toBeInTheDocument();
  });
});
