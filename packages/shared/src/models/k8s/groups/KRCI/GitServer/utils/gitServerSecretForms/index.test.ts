import { describe, expect, it } from "vitest";
import {
  getGitServerSecretFormInUse,
  getGitServerSecretForms,
  gitServerSecretForm,
  hasGitServerSecretRefField,
} from "./index.js";

const { sshKey, existingSecret } = gitServerSecretForm;

const openApiDocument = (specProperties: string[]) => ({
  components: {
    schemas: {
      "com.epam.edp.v2.v1.GitServer": {
        type: "object",
        properties: {
          spec: {
            type: "object",
            properties: Object.fromEntries(specProperties.map((name) => [name, { type: "string" }])),
          },
        },
      },
    },
  },
});

const OPERATOR_2_38_0_SPEC = [
  "gitHost",
  "gitProvider",
  "gitUser",
  "httpsPort",
  "nameSshKeySecret",
  "skipWebhookSSLVerification",
  "sshPort",
  "tektonDisabled",
  "webhookUrl",
];

describe("getGitServerSecretForms", () => {
  it.each(["github", "gitlab", "bitbucket", "gerrit"] as const)(
    "offers only the SSH key for %s on a platform without secretRef",
    (provider) => {
      expect(getGitServerSecretForms(provider, false)).toEqual([sshKey]);
    }
  );

  it.each([
    ["github", [existingSecret]],
    ["gitlab", [sshKey, existingSecret]],
    ["bitbucket", [sshKey]],
    ["gerrit", [sshKey]],
  ] as const)("lists the forms of %s on a platform with secretRef, the default first", (provider, forms) => {
    expect(getGitServerSecretForms(provider, true)).toEqual(forms);
  });
});

describe("getGitServerSecretFormInUse", () => {
  it("is the existing secret for a GitServer with secretRef", () => {
    expect(getGitServerSecretFormInUse({ secretRef: { name: "ci-github" } })).toBe(existingSecret);
  });

  it("is the SSH key for a GitServer with nameSshKeySecret", () => {
    expect(getGitServerSecretFormInUse({ secretRef: undefined })).toBe(sshKey);
  });
});

describe("hasGitServerSecretRefField", () => {
  it("is true when the GitServer schema has spec.secretRef", () => {
    expect(hasGitServerSecretRefField(openApiDocument([...OPERATOR_2_38_0_SPEC, "secretRef"]))).toBe(true);
  });

  it("is false for the GitServer schema of codebase operator 2.38.0", () => {
    expect(hasGitServerSecretRefField(openApiDocument(OPERATOR_2_38_0_SPEC))).toBe(false);
  });

  it.each([
    ["null", null],
    ["a string", "Forbidden"],
    ["an empty document", {}],
    ["a document without the GitServer schema", { components: { schemas: {} } }],
    ["a GitServer schema without spec", { components: { schemas: { "com.epam.edp.v2.v1.GitServer": {} } } }],
  ])("is false for %s", (_label, document) => {
    expect(hasGitServerSecretRefField(document)).toBe(false);
  });
});
