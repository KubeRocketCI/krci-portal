import { describe, expect, it } from "vitest";
import type { GitServer, Secret } from "@my-project/shared";
import { getCreateGitServerInput, getEditGitServerInput } from "./index";

const target = { clusterName: "in-cluster", namespace: "krci" };

const sshValues = {
  gitHost: "gitlab.example.com",
  gitProvider: "gitlab" as const,
  gitUser: "git",
  nameSshKeySecret: "ci-gitlab",
  sshPort: 22,
  httpsPort: 443,
  skipWebhookSSLVerification: false,
  tektonDisabled: false,
  overrideWebhookURL: false,
  webhookURL: "https://gitlab.example.com",
  secretForm: "sshKey" as const,
  secretRefName: "ci-gitlab",
  sshPrivateKey: "private-key",
  sshPublicKey: "",
  token: " glpat-token ",
};

const gerritValues = {
  ...sshValues,
  gitHost: "gerrit.example.com",
  gitProvider: "gerrit" as const,
  gitUser: "edp-ci",
  nameSshKeySecret: "gerrit-ciuser-sshkey",
  sshPort: 29418,
  overrideWebhookURL: true,
  webhookURL: "https://hooks.example.com",
  sshPublicKey: " ssh-rsa AAAA ",
  token: undefined,
};

const secretRefValues = {
  ...sshValues,
  gitHost: "github.com",
  gitProvider: "github" as const,
  secretForm: "existingSecret" as const,
  secretRefName: " ci-github ",
  sshPrivateKey: "",
  token: "",
};

const liveGitServer = { metadata: { name: "gitlab", resourceVersion: "7" }, spec: {} } as unknown as GitServer;
const liveSecret = { metadata: { name: "ci-gitlab", resourceVersion: "3" }, data: {} } as unknown as Secret;

describe("getCreateGitServerInput", () => {
  it("sends the SSH payload of a GitLab GitServer as before secretRef", () => {
    expect(getCreateGitServerInput(sshValues, target)).toEqual({
      clusterName: "in-cluster",
      namespace: "krci",
      mode: "create",
      dirtyFields: { gitServer: true, secret: true },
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
        currentResource: undefined,
      },
      secret: {
        gitProvider: "gitlab",
        sshPrivateKey: "private-key",
        token: "glpat-token",
        currentResource: undefined,
      },
    });
  });

  it.each(["github", "bitbucket"] as const)(
    "sends the SSH payload of a %s GitServer as before secretRef",
    (provider) => {
      const input = getCreateGitServerInput({ ...sshValues, gitProvider: provider }, target);

      expect(input.gitServer).toMatchObject({
        name: provider,
        gitProvider: provider,
        nameSshKeySecret: `ci-${provider}`,
      });
      expect(input.secret).toEqual({
        gitProvider: provider,
        sshPrivateKey: "private-key",
        token: "glpat-token",
        currentResource: undefined,
      });
    }
  );

  it("sends the SSH payload of a Gerrit GitServer as before secretRef", () => {
    expect(getCreateGitServerInput(gerritValues, target)).toEqual({
      clusterName: "in-cluster",
      namespace: "krci",
      mode: "create",
      dirtyFields: { gitServer: true, secret: true },
      gitServer: {
        name: "gerrit",
        gitHost: "gerrit.example.com",
        gitProvider: "gerrit",
        gitUser: "edp-ci",
        nameSshKeySecret: "gerrit-ciuser-sshkey",
        sshPort: 29418,
        httpsPort: 443,
        skipWebhookSSLVerification: false,
        tektonDisabled: false,
        webhookUrl: "https://hooks.example.com",
        currentResource: undefined,
      },
      secret: {
        gitProvider: "gerrit",
        sshPrivateKey: "private-key",
        sshPublicKey: "ssh-rsa AAAA",
        currentResource: undefined,
      },
    });
  });

  it("sends secretRef, no SSH field and no secret for an existing secret", () => {
    const input = getCreateGitServerInput(secretRefValues, target);

    expect(input).toStrictEqual({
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
});

describe("getEditGitServerInput", () => {
  it("sends the SSH payload as before secretRef", () => {
    const input = getEditGitServerInput(sshValues, target, {
      gitServer: liveGitServer,
      secret: liveSecret,
      dirty: { gitServer: true, secret: false },
    });

    expect(input).toEqual({
      clusterName: "in-cluster",
      namespace: "krci",
      mode: "edit",
      dirtyFields: { gitServer: true, secret: false },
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
        currentResource: liveGitServer,
      },
      secret: {
        gitProvider: "gitlab",
        sshPrivateKey: "private-key",
        token: "glpat-token",
        currentResource: liveSecret,
      },
    });
  });

  it("sends secretRef and no secret for a GitServer with secretRef", () => {
    const gitServer = { metadata: { name: "github-app" }, spec: {} } as unknown as GitServer;

    const input = getEditGitServerInput(secretRefValues, target, {
      gitServer,
      secret: undefined,
      dirty: { gitServer: true, secret: true },
    });

    expect(input.dirtyFields).toEqual({ gitServer: true, secret: false });
    expect(input.gitServer).toStrictEqual({
      name: "github-app",
      gitHost: "github.com",
      gitProvider: "github",
      secretRef: { name: "ci-github" },
      httpsPort: 443,
      skipWebhookSSLVerification: false,
      tektonDisabled: false,
      webhookUrl: undefined,
      currentResource: gitServer,
    });
    expect(input).not.toHaveProperty("secret");
  });
});
