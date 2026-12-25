import { ToursProvider } from "@/modules/tours";
import { TestProviders } from "@/test/utils";
import { safeEncode as encode } from "@my-project/shared";
import type { GitServer, Secret } from "@my-project/shared";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EditGitServerDialog } from "../EditGitServerDialog";

const { manage, watchSecret } = vi.hoisted(() => ({ manage: vi.fn(), watchSecret: vi.fn() }));

vi.mock("@/core/providers/trpc", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTRPCClient: () => ({ k8s: { manageGitServerIntegration: { mutate: manage } } }),
}));

vi.mock("@/k8s/api/groups/Core/Secret", () => ({ useSecretWatchItem: watchSecret }));

const sshGitServer = {
  metadata: { name: "gitlab", namespace: "krci", uid: "uid-1", resourceVersion: "7" },
  spec: {
    gitProvider: "gitlab",
    gitHost: "gitlab.example.com",
    gitUser: "git",
    httpsPort: 443,
    sshPort: 22,
    nameSshKeySecret: "ci-gitlab",
  },
} as unknown as GitServer;

const sshSecret = {
  metadata: { name: "ci-gitlab", namespace: "krci", resourceVersion: "3" },
  data: { id_rsa: encode("private-key\n"), token: encode("old-token"), secretString: encode("webhook-secret") },
} as unknown as Secret;

const secretRefGitServer = {
  metadata: { name: "github", namespace: "krci", uid: "uid-2", resourceVersion: "9" },
  spec: {
    gitProvider: "github",
    gitHost: "github.com",
    gitUser: "git",
    httpsPort: 443,
    secretRef: { name: "ci-github" },
  },
} as unknown as GitServer;

const renderForm = async (gitServer: GitServer, secret: Secret | undefined) => {
  watchSecret.mockReturnValue({ query: { data: secret } });

  render(
    <TestProviders defaultNamespace="krci" contentWrapper={ToursProvider}>
      <EditGitServerDialog isOpen onClose={() => {}} gitServer={gitServer} webhookURL="" />
    </TestProviders>
  );

  return screen.findByPlaceholderText("host-name.com");
};

describe("EditGitServerForm", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    manage.mockResolvedValue({ success: true, data: { message: "ok" } });
  });

  describe("a GitServer with secretRef", () => {
    it("shows the secret name and no SSH or credentials field", async () => {
      await renderForm(secretRefGitServer, undefined);

      expect(screen.getByPlaceholderText("Enter secret name")).toHaveValue("ci-github");
      expect(screen.queryByPlaceholderText("git", { exact: true })).not.toBeInTheDocument();
      expect(screen.queryByPlaceholderText("Enter SSH port")).not.toBeInTheDocument();
      expect(screen.queryByPlaceholderText(/BEGIN OPENSSH PRIVATE KEY/)).not.toBeInTheDocument();
      expect(screen.queryByPlaceholderText("Enter token")).not.toBeInTheDocument();
      expect(watchSecret).toHaveBeenCalledWith({ name: undefined });
    });

    it("saves secretRef, no SSH field and no secret", async () => {
      const user = userEvent.setup();
      const host = await renderForm(secretRefGitServer, undefined);

      await user.clear(host);
      await user.type(host, "github.example.com");
      await user.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => expect(manage).toHaveBeenCalledOnce());
      expect(manage.mock.calls[0][0]).toStrictEqual({
        clusterName: "in-cluster",
        namespace: "krci",
        mode: "edit",
        dirtyFields: { gitServer: true, secret: false },
        gitServer: {
          name: "github",
          gitHost: "github.example.com",
          gitProvider: "github",
          secretRef: { name: "ci-github" },
          httpsPort: 443,
          skipWebhookSSLVerification: false,
          tektonDisabled: false,
          webhookUrl: undefined,
          currentResource: secretRefGitServer,
        },
      });
    });

    it("saves a new secret name", async () => {
      const user = userEvent.setup();
      await renderForm(secretRefGitServer, undefined);

      const secretName = screen.getByPlaceholderText("Enter secret name");
      await user.clear(secretName);
      await user.type(secretName, "ci-github-app");
      await user.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => expect(manage).toHaveBeenCalledOnce());
      expect(manage.mock.calls[0][0]).toMatchObject({
        dirtyFields: { gitServer: true, secret: false },
        gitServer: { secretRef: { name: "ci-github-app" } },
      });
    });
  });

  describe("a GitServer with nameSshKeySecret", () => {
    it("shows the SSH fields and no secret name", async () => {
      await renderForm(sshGitServer, sshSecret);

      expect(screen.getByPlaceholderText("git", { exact: true })).toHaveValue("git");
      expect(screen.getByPlaceholderText("Enter SSH port")).toHaveDisplayValue("22");
      expect(screen.getByPlaceholderText("Enter token")).toHaveValue("old-token");
      expect(screen.queryByPlaceholderText("Enter secret name")).not.toBeInTheDocument();
      expect(watchSecret).toHaveBeenCalledWith({ name: "ci-gitlab" });
    });

    it("sends the payload as before secretRef for a new token", async () => {
      const user = userEvent.setup();
      await renderForm(sshGitServer, sshSecret);

      const token = screen.getByPlaceholderText("Enter token");
      await user.clear(token);
      await user.type(token, "new-token");
      await user.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => expect(manage).toHaveBeenCalledOnce());
      expect(manage).toHaveBeenCalledWith({
        clusterName: "in-cluster",
        namespace: "krci",
        mode: "edit",
        dirtyFields: { gitServer: false, secret: true },
        gitServer: {
          name: "gitlab",
          gitHost: "gitlab.example.com",
          gitProvider: "gitlab",
          gitUser: "git",
          nameSshKeySecret: "ci-gitlab",
          sshPort: 22,
          httpsPort: 443,
          skipWebhookSSLVerification: false,
          tektonDisabled: false,
          webhookUrl: undefined,
          currentResource: sshGitServer,
        },
        secret: {
          gitProvider: "gitlab",
          sshPrivateKey: "private-key\n",
          token: "new-token",
          currentResource: sshSecret,
        },
      });
    });
  });
});
