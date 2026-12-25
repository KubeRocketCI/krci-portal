import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GitServer, GitServerDraft } from "../../groups/KRCI/index.js";
import { createGitServerDraft } from "./gitserver/create/index.js";
import { editGitServer } from "./gitserver/edit/index.js";

type Provider = "github" | "gitlab" | "bitbucket" | "gerrit";

// Reference output for a GitServer with nameSshKeySecret. Do not record it again from the code under test.
const recorded: Record<Provider, { created: GitServerDraft; edited: GitServer }> = JSON.parse(
  readFileSync(new URL("./__fixtures__/sshGitServers.json", import.meta.url), "utf8")
);

const GIT_HOSTS: Record<Provider, string> = {
  github: "github.com",
  gitlab: "gitlab.example.com",
  bitbucket: "bitbucket.org",
  gerrit: "gerrit.example.com",
};

const sshInput = (provider: Provider) => ({
  gitHost: GIT_HOSTS[provider],
  gitProvider: provider,
  nameSshKeySecret: `ci-${provider}`,
  gitUser: "git",
  httpsPort: 443,
  sshPort: 22,
  skipWebhookSSLVerification: false,
  tektonDisabled: false,
  webhookUrl: undefined,
});

describe.each(Object.keys(GIT_HOSTS) as Provider[])("a %s GitServer with nameSshKeySecret", (provider) => {
  it("is created as before secretRef", () => {
    expect(createGitServerDraft({ name: provider, ...sshInput(provider) })).toEqual(recorded[provider].created);
  });

  it("is edited as before secretRef", () => {
    const live = {
      ...recorded[provider].created,
      metadata: recorded[provider].edited.metadata,
      status: recorded[provider].edited.status,
    } as GitServer;

    const edited = editGitServer(live, {
      ...sshInput(provider),
      gitHost: `new.${GIT_HOSTS[provider]}`,
      httpsPort: 8443,
      sshPort: 2222,
      skipWebhookSSLVerification: true,
      tektonDisabled: true,
      webhookUrl: "https://hooks.example.com",
    });

    expect(edited).toEqual(recorded[provider].edited);
  });
});
