import { describe, expect, it } from "vitest";
import { resolveGitServerCloneSource } from "./index.js";

describe("resolveGitServerCloneSource", () => {
  describe("with secretRef", () => {
    it.each([
      { gitProvider: "github", gitHost: "github.com" },
      { gitProvider: "gitlab", gitHost: "gitlab.com" },
      { gitProvider: "bitbucket", gitHost: "bitbucket.org" },
      { gitProvider: "gerrit", gitHost: "gerrit.example.com" },
    ] as const)("returns the HTTPS URL of $gitProvider without port 443", ({ gitProvider, gitHost }) => {
      const spec = { gitProvider, gitHost, httpsPort: 443, secretRef: { name: "ci-app" } };

      expect(resolveGitServerCloneSource({ spec }, "/org/app")).toEqual({
        transport: "https",
        secretName: "ci-app",
        cloneUrl: `https://${gitHost}/org/app.git`,
      });
    });

    it.each(["github", "gitlab", "bitbucket", "gerrit"] as const)(
      "keeps another port in the HTTPS URL of %s",
      (gitProvider) => {
        const spec = { gitProvider, gitHost: "git.example.com", httpsPort: 8443, secretRef: { name: "ci-app" } };

        expect(resolveGitServerCloneSource({ spec }, "org/app").cloneUrl).toBe(
          "https://git.example.com:8443/org/app.git"
        );
      }
    );

    it("does not use gitUser and sshPort", () => {
      const spec = {
        gitProvider: "github",
        gitHost: "github.com",
        httpsPort: 443,
        gitUser: "git",
        sshPort: 22,
        secretRef: { name: "ci-app" },
      } as const;

      expect(resolveGitServerCloneSource({ spec }, "/org/app").cloneUrl).toBe("https://github.com/org/app.git");
    });
  });

  describe("with nameSshKeySecret", () => {
    it.each([
      { gitProvider: "github", gitHost: "github.com", cloneUrl: "git@github.com:org/app" },
      { gitProvider: "gitlab", gitHost: "gitlab.com", cloneUrl: "git@gitlab.com:org/app" },
      { gitProvider: "bitbucket", gitHost: "bitbucket.org", cloneUrl: "git@ssh.bitbucket.org:org/app" },
      { gitProvider: "gerrit", gitHost: "gerrit.example.com", cloneUrl: "ssh://git@gerrit.example.com:29418/org/app" },
    ] as const)("returns the SSH URL of $gitProvider", ({ gitProvider, gitHost, cloneUrl }) => {
      const spec = {
        gitProvider,
        gitHost,
        httpsPort: 8443,
        gitUser: "git",
        sshPort: 29418,
        nameSshKeySecret: "ci-ssh",
      };

      expect(resolveGitServerCloneSource({ spec }, "/org/app")).toEqual({
        transport: "ssh",
        secretName: "ci-ssh",
        cloneUrl,
      });
    });

    it("omits the port of a Gerrit URL when sshPort is unset", () => {
      const spec = {
        gitProvider: "gerrit",
        gitHost: "gerrit.example.com",
        httpsPort: 443,
        gitUser: "edp-ci",
        nameSshKeySecret: "gerrit-ciuser-sshkey",
      } as const;

      expect(resolveGitServerCloneSource({ spec }, "/app").cloneUrl).toBe("ssh://edp-ci@gerrit.example.com/app");
    });

    it("uses the user git when gitUser is unset", () => {
      const spec = {
        gitProvider: "gitlab",
        gitHost: "gitlab.com",
        httpsPort: 443,
        nameSshKeySecret: "ci-ssh",
      } as const;

      expect(resolveGitServerCloneSource({ spec }, "/org/app").cloneUrl).toBe("git@gitlab.com:org/app");
    });
  });

  it.each([{}, { nameSshKeySecret: "" }])("gives no secret name for a GitServer that names no secret", (secret) => {
    const spec = { gitProvider: "github", gitHost: "github.com", httpsPort: 443, ...secret } as const;

    expect(resolveGitServerCloneSource({ spec }, "/org/app")).toEqual({
      transport: "ssh",
      secretName: undefined,
      cloneUrl: "git@github.com:org/app",
    });
  });
});
