import { describe, it, expect } from "vitest";
import { createGitServerSecretDraft, createGitServerSecretName } from "./index.js";
import { ZodError } from "../../../../../../zod.js";
import { gitProvider } from "../../../../groups/KRCI/index.js";
import { SECRET_LABEL_SECRET_TYPE } from "../../../constants.js";
import { safeDecode } from "../../../../../../utils/index.js";

describe("createGitServerSecretDraft", () => {
  describe("GitHub provider", () => {
    it("should create a valid GitHub secret draft", () => {
      const input = {
        gitProvider: gitProvider.github,
        secretName: "ci-github",
        sshPrivateKey: "-----BEGIN RSA PRIVATE KEY-----\ntest-key\n-----END RSA PRIVATE KEY-----",
        token: "ghp_test_token_123",
      };

      const result = createGitServerSecretDraft(input);

      expect(result).toMatchObject({
        apiVersion: "v1",
        kind: "Secret",
        metadata: {
          name: "ci-github",
          labels: {
            [SECRET_LABEL_SECRET_TYPE]: "repository",
          },
        },
      });

      expect(result.data?.id_rsa).toBeDefined();
      expect(result.data?.token).toBeDefined();
      expect(result.data?.username).toBeDefined();
    });

    it("should throw ZodError when token is missing for GitHub", () => {
      const input = {
        gitProvider: gitProvider.github,
        secretName: "ci-github",
        sshPrivateKey: "test-key",
      } as any;

      expect(() => createGitServerSecretDraft(input)).toThrow(ZodError);
    });
  });

  describe("GitLab provider", () => {
    it("should create a valid GitLab secret draft", () => {
      const input = {
        gitProvider: gitProvider.gitlab,
        secretName: "ci-gitlab",
        sshPrivateKey: "-----BEGIN RSA PRIVATE KEY-----\ntest-key\n-----END RSA PRIVATE KEY-----",
        token: "glpat-test_token_123",
      };

      const result = createGitServerSecretDraft(input);

      expect(result.metadata.name).toBe("ci-gitlab");
      expect(result.data?.id_rsa).toBeDefined();
      expect(result.data?.token).toBeDefined();
    });

    it("should use the per-server secret name for a second GitLab server", () => {
      const input = {
        gitProvider: gitProvider.gitlab,
        secretName: "ci-gitlab-second",
        sshPrivateKey: "test-key",
        token: "glpat-test_token_123",
      };

      const result = createGitServerSecretDraft(input);

      expect(result.metadata.name).toBe("ci-gitlab-second");
    });

    it("should throw ZodError when token is missing for GitLab", () => {
      const input = {
        gitProvider: gitProvider.gitlab,
        secretName: "ci-gitlab",
        sshPrivateKey: "test-key",
      } as any;

      expect(() => createGitServerSecretDraft(input)).toThrow(ZodError);
    });
  });

  describe("Bitbucket provider", () => {
    it("should create a valid Bitbucket secret draft", () => {
      const input = {
        gitProvider: gitProvider.bitbucket,
        secretName: "ci-bitbucket",
        sshPrivateKey: "-----BEGIN RSA PRIVATE KEY-----\ntest-key\n-----END RSA PRIVATE KEY-----",
        token: "bitbucket_test_token",
      };

      const result = createGitServerSecretDraft(input);

      expect(result.metadata.name).toBe("ci-bitbucket");
      expect(result.data?.id_rsa).toBeDefined();
      expect(result.data?.token).toBeDefined();
    });

    it("should throw ZodError when token is missing for Bitbucket", () => {
      const input = {
        gitProvider: gitProvider.bitbucket,
        secretName: "ci-bitbucket",
        sshPrivateKey: "test-key",
      } as any;

      expect(() => createGitServerSecretDraft(input)).toThrow(ZodError);
    });
  });

  describe("Gerrit provider", () => {
    it("should create a valid Gerrit secret draft", () => {
      const input = {
        gitProvider: gitProvider.gerrit,
        secretName: "gerrit-ciuser-sshkey",
        sshPrivateKey: "-----BEGIN RSA PRIVATE KEY-----\ntest-key\n-----END RSA PRIVATE KEY-----",
        sshPublicKey: "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQC...",
      };

      const result = createGitServerSecretDraft(input);

      expect(result.metadata.name).toBe("gerrit-ciuser-sshkey");
      expect(result.data?.id_rsa).toBeDefined();
      expect(result.data?.["id_rsa.pub"]).toBeDefined();
      expect(result.data?.username).toBeDefined();
    });

    it("should throw ZodError when sshPublicKey is missing for Gerrit", () => {
      const input = {
        gitProvider: gitProvider.gerrit,
        secretName: "gerrit-ciuser-sshkey",
        sshPrivateKey: "test-key",
      } as any;

      expect(() => createGitServerSecretDraft(input)).toThrow(ZodError);
    });

    it("should not require token for Gerrit", () => {
      const input = {
        gitProvider: gitProvider.gerrit,
        secretName: "gerrit-ciuser-sshkey",
        sshPrivateKey: "test-key",
        sshPublicKey: "test-public-key",
      };

      const result = createGitServerSecretDraft(input);

      expect(result.data?.token).toBeUndefined();
    });
  });

  describe("webhook secret", () => {
    it.each([
      [gitProvider.github, ["id_rsa", "secretString", "token", "username"]],
      [gitProvider.gitlab, ["id_rsa", "secretString", "token"]],
      [gitProvider.bitbucket, ["id_rsa", "secretString", "token"]],
    ] as const)("writes secretString next to the keys of a %s secret", (provider, keys) => {
      const result = createGitServerSecretDraft({
        gitProvider: provider,
        secretName: `ci-${provider}`,
        sshPrivateKey: "test-key",
        token: "test-token",
      });

      expect(Object.keys(result.data ?? {}).sort()).toEqual(keys);
      expect(safeDecode(result.data?.secretString ?? "")).toMatch(/^[A-Za-z0-9_-]{32,}$/);
    });

    it("gives each secret its own secretString", () => {
      const input = {
        gitProvider: gitProvider.gitlab,
        secretName: "ci-gitlab",
        sshPrivateKey: "test-key",
        token: "test-token",
      };

      expect(createGitServerSecretDraft(input).data?.secretString).not.toBe(
        createGitServerSecretDraft(input).data?.secretString
      );
    });
  });

  describe("validation", () => {
    it("should throw ZodError when gitProvider is missing", () => {
      const input = {
        secretName: "ci-github",
        sshPrivateKey: "test-key",
        token: "test-token",
      } as any;

      expect(() => createGitServerSecretDraft(input)).toThrow(ZodError);
    });

    it("should throw ZodError when sshPrivateKey is missing", () => {
      const input = {
        gitProvider: gitProvider.github,
        secretName: "ci-github",
        token: "test-token",
      } as any;

      expect(() => createGitServerSecretDraft(input)).toThrow(ZodError);
    });

    it("should throw ZodError when secretName is missing", () => {
      const input = {
        gitProvider: gitProvider.github,
        sshPrivateKey: "test-key",
        token: "test-token",
      } as any;

      expect(() => createGitServerSecretDraft(input)).toThrow(ZodError);
    });

    it("should throw ZodError when secretName is not a valid Kubernetes name", () => {
      const input = {
        gitProvider: gitProvider.github,
        secretName: "Invalid_Secret_Name",
        sshPrivateKey: "test-key",
        token: "test-token",
      };

      expect(() => createGitServerSecretDraft(input)).toThrow(ZodError);
    });

    it("should enforce DNS-1123 label boundaries around dots in secretName", () => {
      const base = {
        gitProvider: gitProvider.github,
        sshPrivateKey: "test-key",
        token: "test-token",
      };

      expect(() => createGitServerSecretDraft({ ...base, secretName: "a..b" })).toThrow(ZodError);
      expect(() => createGitServerSecretDraft({ ...base, secretName: "a.-b" })).toThrow(ZodError);
      expect(createGitServerSecretDraft({ ...base, secretName: "ci-gitlab.example" }).metadata.name).toBe(
        "ci-gitlab.example"
      );
    });

    it("should throw ZodError for invalid gitProvider", () => {
      const input = {
        gitProvider: "invalid-provider",
        secretName: "ci-github",
        sshPrivateKey: "test-key",
        token: "test-token",
      } as any;

      expect(() => createGitServerSecretDraft(input)).toThrow(ZodError);
    });

    it("should handle empty strings for token", () => {
      const input = {
        gitProvider: gitProvider.github,
        secretName: "ci-github",
        sshPrivateKey: "test-key",
        token: "",
      };

      const result = createGitServerSecretDraft(input);

      expect(result.data?.token).toBe("");
    });
  });

  describe("createGitServerSecretName", () => {
    it("should return gerrit-ciuser-sshkey for the default gerrit server", () => {
      expect(createGitServerSecretName(gitProvider.gerrit, "gerrit")).toBe("gerrit-ciuser-sshkey");
    });

    it("should return ci-<name> for a non-default gerrit server", () => {
      expect(createGitServerSecretName(gitProvider.gerrit, "gerrit-second")).toBe("ci-gerrit-second");
    });

    it("should return ci-<name> for the default github server", () => {
      expect(createGitServerSecretName(gitProvider.github, "github")).toBe("ci-github");
    });

    it("should return ci-<name> for the default gitlab server", () => {
      expect(createGitServerSecretName(gitProvider.gitlab, "gitlab")).toBe("ci-gitlab");
    });

    it("should return ci-<name> for a second gitlab server", () => {
      expect(createGitServerSecretName(gitProvider.gitlab, "gitlab-second")).toBe("ci-gitlab-second");
    });

    it("should return ci-<name> for the default bitbucket server", () => {
      expect(createGitServerSecretName(gitProvider.bitbucket, "bitbucket")).toBe("ci-bitbucket");
    });
  });

  describe("SSH key handling", () => {
    it("should trim and add newline to SSH private key", () => {
      const input = {
        gitProvider: gitProvider.github,
        secretName: "ci-github",
        sshPrivateKey: "test-key-with-spaces  ",
        token: "test-token",
      };

      const result = createGitServerSecretDraft(input);

      const decodedKey = Buffer.from(result.data?.id_rsa as string, "base64").toString("utf-8");
      expect(decodedKey).toBe("test-key-with-spaces\n");
    });

    it("should handle multiline SSH keys", () => {
      const sshKey = `-----BEGIN RSA PRIVATE KEY-----
MIIEpAIBAAKCAQEA1234567890
test-key-content
-----END RSA PRIVATE KEY-----`;

      const input = {
        gitProvider: gitProvider.github,
        secretName: "ci-github",
        sshPrivateKey: sshKey,
        token: "test-token",
      };

      const result = createGitServerSecretDraft(input);

      expect(result.data?.id_rsa).toBeDefined();
    });

    it("should handle unicode characters in tokens", () => {
      const input = {
        gitProvider: gitProvider.github,
        secretName: "ci-github",
        sshPrivateKey: "test-key",
        token: "token-with-unicode-日本語",
      };

      const result = createGitServerSecretDraft(input);

      const decodedToken = Buffer.from(result.data?.token as string, "base64").toString("utf-8");
      expect(decodedToken).toBe("token-with-unicode-日本語");
    });
  });
});
