import { readFileSync } from "node:fs";
import { v4 as uuidv4 } from "uuid";
import { describe, expect, it, Mock, vi } from "vitest";
import { Codebase, CodebaseBranch, GitServer } from "../../../KRCI/index.js";
import { Pipeline } from "../../Pipeline/types.js";
import { TriggerTemplate } from "../../TriggerTemplate/types.js";
import { PipelineRun } from "../types.js";
import { createBuildPipelineRunDraft } from "./createBuildPipelineRunDraft/index.js";
import { createPipelineRunDraftFromPipeline } from "./createPipelineRunDraftFromPipeline/index.js";
import { createSecurityPipelineRunDraft } from "./createSecurityPipelineRunDraft/index.js";
import { needsGitServerSecret } from "./gitSource/index.js";

vi.mock("uuid", () => ({ v4: vi.fn() }));
(uuidv4 as Mock).mockReturnValue("abcd");

const readFixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`./__fixtures__/edpTekton/${name}`, import.meta.url), "utf8"));

const PROVIDERS = ["github", "gitlab", "bitbucket"] as const;
const KINDS = ["build", "security"] as const;

type Provider = (typeof PROVIDERS)[number];
type Kind = (typeof KINDS)[number];

const GIT_HOSTS: Record<Provider, string> = {
  github: "github.com",
  gitlab: "gitlab.example.com",
  bitbucket: "bitbucket.org",
};

const codebase = {
  metadata: { name: "app" },
  spec: { gitUrlPath: "/group/app", buildTool: "npm", commitMessagePattern: "^.+$" },
} as unknown as Codebase;

const codebaseBranch = {
  metadata: { name: "app-main" },
  spec: { branchName: "main", pipelines: { build: "app-build", security: "app-security" } },
} as unknown as CodebaseBranch;

const sshGitServer = (provider: Provider) =>
  ({
    metadata: { name: provider },
    spec: {
      gitProvider: provider,
      gitHost: GIT_HOSTS[provider],
      gitUser: "git",
      httpsPort: 443,
      sshPort: 22,
      nameSshKeySecret: `ci-${provider}`,
    },
  }) as GitServer;

const makeRun = (
  triggerTemplates: Record<string, TriggerTemplate>,
  provider: Provider,
  kind: Kind,
  gitServer: GitServer
) => {
  const triggerTemplate = triggerTemplates[`${provider}-${kind}-template`];
  const input = {
    codebase,
    codebaseBranch,
    gitServer,
    triggerTemplate,
    pipelineRunTemplate: triggerTemplate.spec?.resourcetemplates?.[0] as unknown as PipelineRun,
  };

  return kind === "build" ? createBuildPipelineRunDraft(input) : createSecurityPipelineRunDraft(input);
};

describe("runs on the TriggerTemplates of edp-tekton 0.30.0", () => {
  const { triggerTemplates } = readFixture("triggerTemplates-0.30.0.json");
  // Made by the builders of krci-portal 42da6240, equal to those of v0.11.0 (platform 3.17.0).
  const golden = readFixture("runs-0.30.0.golden.json");

  for (const provider of PROVIDERS) {
    for (const kind of KINDS) {
      it(`${provider} ${kind}: the run is the run of platform 3.17.0`, () => {
        expect(makeRun(triggerTemplates, provider, kind, sshGitServer(provider))).toEqual(
          golden[`${provider}-${kind}`]
        );
      });
    }
  }
});

const secretRefGitServer = (provider: Provider) =>
  ({
    metadata: { name: provider },
    spec: {
      gitProvider: provider,
      gitHost: GIT_HOSTS[provider],
      httpsPort: 443,
      secretRef: { name: `${provider}-app` },
    },
  }) as GitServer;

const SSH_URLS: Record<Provider, string> = {
  github: "git@github.com:group/app",
  gitlab: "git@gitlab.example.com:group/app",
  bitbucket: "git@ssh.bitbucket.org:group/app",
};

const HTTPS_URLS: Record<Provider, string> = {
  github: "https://github.com/group/app.git",
  gitlab: "https://gitlab.example.com/group/app.git",
  bitbucket: "https://bitbucket.org/group/app.git",
};

const gitSourceOf = (run: PipelineRun) => ({
  url: run.spec.params?.find((param) => param.name === "git-source-url")?.value,
  secrets: Object.fromEntries(
    (run.spec.workspaces ?? []).flatMap((workspace) =>
      workspace.secret ? [[workspace.name, workspace.secret.secretName]] : []
    )
  ),
});

describe("runs on the TriggerTemplates of edp-tekton 0.31.0", () => {
  const { triggerTemplates } = readFixture("triggerTemplates-0.31.0.json");

  for (const provider of PROVIDERS) {
    for (const kind of KINDS) {
      it(`${provider} ${kind}, GitServer with nameSshKeySecret: its secret and the SSH URL`, () => {
        expect(gitSourceOf(makeRun(triggerTemplates, provider, kind, sshGitServer(provider)))).toEqual({
          url: SSH_URLS[provider],
          secrets: { "git-creds": `ci-${provider}` },
        });
      });

      it(`${provider} ${kind}, GitServer with secretRef: its secret and the HTTPS URL`, () => {
        expect(gitSourceOf(makeRun(triggerTemplates, provider, kind, secretRefGitServer(provider)))).toEqual({
          url: HTTPS_URLS[provider],
          secrets: { "git-creds": `${provider}-app` },
        });
      });
    }
  }
});

describe("a TriggerTemplate with a fixed Git secret name and a GitServer with secretRef", () => {
  const { triggerTemplates } = readFixture("triggerTemplates-0.30.0.json");

  it.each(KINDS)("%s: the secret and the URL come from the GitServer", (kind) => {
    expect(gitSourceOf(makeRun(triggerTemplates, "github", kind, secretRefGitServer("github")))).toEqual({
      url: HTTPS_URLS.github,
      secrets: { "ssh-creds": "github-app" },
    });
  });
});

describe('a "Run with params" draft', () => {
  const pipelineOf = (name: string) =>
    ({
      metadata: { name: "app-pipeline", labels: { "app.edp.epam.com/triggertemplate": name } },
      spec: { params: [{ name: "CODEBASE_NAME", type: "string", default: "" }] },
    }) as unknown as Pipeline;

  const templateNames = PROVIDERS.flatMap((provider) => KINDS.map((kind) => `${provider}-${kind}-template`));

  it.each(templateNames)("edp-tekton 0.30.0, %s: needs no GitServer", (name) => {
    const { triggerTemplates } = readFixture("triggerTemplates-0.30.0.json");

    expect(needsGitServerSecret(createPipelineRunDraftFromPipeline(triggerTemplates[name], pipelineOf(name)))).toBe(
      false
    );
  });

  it.each(templateNames)("edp-tekton 0.31.0, %s: needs the secret of the GitServer", (name) => {
    const { triggerTemplates } = readFixture("triggerTemplates-0.31.0.json");

    expect(needsGitServerSecret(createPipelineRunDraftFromPipeline(triggerTemplates[name], pipelineOf(name)))).toBe(
      true
    );
  });
});
