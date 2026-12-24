import { describe, expect, it } from "vitest";
import type { GitServerCloneSource } from "../../../../KRCI/index.js";
import {
  bindGitCredentialsWorkspace,
  bindGitServerSecret,
  getGitSourceProject,
  needsGitServerSecret,
  withGitServerSource,
} from "./index.js";

const HTTPS: GitServerCloneSource = {
  transport: "https",
  cloneUrl: "https://github.com/org/app.git",
  secretName: "github-app",
};

const SSH: GitServerCloneSource = { transport: "ssh", cloneUrl: "git@gitlab.com:org/app", secretName: "ci-gitlab" };

const runWith = (secretName: string | undefined, url?: string, workspace = "git-creds") => ({
  spec: {
    params: url === undefined ? [] : [{ name: "git-source-url", value: url }],
    workspaces: [
      { name: "shared-workspace", volumeClaimTemplate: {} },
      { name: workspace, secret: { secretName } },
    ],
  },
});

type TestRun = ReturnType<typeof runWith>;

const sourceOf = (run: TestRun) => ({
  secretName: run.spec.workspaces[1].secret?.secretName,
  url: run.spec.params[0]?.value,
});

const MALFORMED = [
  { manifest: "null", run: null },
  { manifest: "a manifest with no spec", run: {} },
  { manifest: "workspaces and params that are not lists", run: { spec: { workspaces: "git-creds", params: {} } } },
  { manifest: "a list with a null entry", run: { spec: { workspaces: [null], params: [null] } } },
];

describe("needsGitServerSecret", () => {
  it.each(["", undefined, "$(tt.params.gitSecretName)"])("is true for the secret name %j", (secretName) => {
    expect(needsGitServerSecret(runWith(secretName))).toBe(true);
  });

  it("is true for the name ssh-creds of the workspace", () => {
    expect(needsGitServerSecret(runWith("", undefined, "ssh-creds"))).toBe(true);
  });

  it("is false for a fixed secret name", () => {
    expect(needsGitServerSecret(runWith("ci-gitlab"))).toBe(false);
  });

  it("is false for an unset secret of another workspace", () => {
    expect(needsGitServerSecret(runWith("", undefined, "docker-config"))).toBe(false);
  });

  it.each(MALFORMED)("is false for $manifest", ({ run }) => {
    expect(needsGitServerSecret(run as never)).toBe(false);
  });
});

describe("bindGitServerSecret", () => {
  it("keeps a fixed secret name with an SSH source", () => {
    const run = runWith("ci-template");

    bindGitServerSecret(run, SSH);

    expect(sourceOf(run).secretName).toBe("ci-template");
  });

  it("replaces a fixed secret name with an HTTPS source", () => {
    const run = runWith("ci-template");

    bindGitServerSecret(run, HTTPS);

    expect(sourceOf(run).secretName).toBe("github-app");
  });

  it("keeps an unset secret name when the GitServer names no secret", () => {
    const run = runWith("$(tt.params.gitSecretName)");

    bindGitServerSecret(run, { ...SSH, secretName: undefined });

    expect(sourceOf(run).secretName).toBe("$(tt.params.gitSecretName)");
  });
});

describe("withGitServerSource", () => {
  const bound = (run: TestRun, source: GitServerCloneSource) => {
    const result = withGitServerSource(run, source);
    if (result.fault) throw new Error(result.fault);
    return sourceOf(result.run);
  };

  it.each([
    { case: "an empty URL", url: "" },
    { case: "the example URL of the autotests TriggerTemplate", url: "https://github.com/<org-or-account-name>/repo" },
  ])("sets the secret name and replaces $case", ({ url }) => {
    expect(bound(runWith("", url), SSH)).toEqual({ secretName: "ci-gitlab", url: "git@gitlab.com:org/app" });
  });

  it.each([
    { case: "an SSH URL with an SSH GitServer", url: "git@gitlab.com:fork/app", source: SSH, secretName: "ci-gitlab" },
    {
      case: "an HTTPS URL with an HTTPS GitServer",
      url: "https://github.com/fork/app.git",
      source: HTTPS,
      secretName: "github-app",
    },
  ])("keeps the URL of the user: $case", ({ url, source, secretName }) => {
    expect(bound(runWith("", url), source)).toEqual({ secretName, url });
  });

  it("adds no URL param to a run that has none", () => {
    const result = withGitServerSource(runWith(""), HTTPS);

    expect(result).toEqual({
      run: {
        spec: {
          params: [],
          workspaces: [
            { name: "shared-workspace", volumeClaimTemplate: {} },
            { name: "git-creds", secret: { secretName: "github-app" } },
          ],
        },
      },
    });
  });

  it.each([
    { fault: "url_conflict", url: "git@github.com:org/app", source: HTTPS },
    { fault: "no_secret", url: "", source: { ...SSH, secretName: undefined } },
  ])("gives the fault $fault and leaves the run as it was", ({ fault, url, source }) => {
    const run = runWith("", url);

    expect(withGitServerSource(run, source)).toEqual({ fault });
    expect(run).toEqual(runWith("", url));
  });

  it("does not change the run that it gets", () => {
    const run = runWith("", "");

    withGitServerSource(run, SSH);

    expect(run).toEqual(runWith("", ""));
  });
});

describe("getGitSourceProject", () => {
  it("is the value of the param CODEBASE_NAME", () => {
    expect(getGitSourceProject({ spec: { params: [{ name: "CODEBASE_NAME", value: "app" }] } })).toBe("app");
  });

  it.each([
    { case: "an empty value", params: [{ name: "CODEBASE_NAME", value: "" }] },
    { case: "an array value", params: [{ name: "CODEBASE_NAME", value: ["app"] }] },
    { case: "no such param", params: [] },
  ])("is undefined for $case", ({ params }) => {
    expect(getGitSourceProject({ spec: { params } })).toBeUndefined();
  });

  it.each(MALFORMED)("is undefined for $manifest", ({ run }) => {
    expect(getGitSourceProject(run as never)).toBeUndefined();
  });
});

describe("bindGitCredentialsWorkspace", () => {
  it.each(MALFORMED)("leaves $manifest as it is", ({ run }) => {
    const before = structuredClone(run);

    bindGitCredentialsWorkspace(run as never);

    expect(run).toEqual(before);
  });
});
