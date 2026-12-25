import { z } from "../../../../../../../zod.js";
import type { GitProvider } from "../../../common/types.js";
import { k8sGitServerConfig } from "../../constants.js";
import type { GitServer } from "../../types.js";

export const gitServerSecretForm = {
  sshKey: "sshKey",
  existingSecret: "existingSecret",
} as const;

export type GitServerSecretForm = (typeof gitServerSecretForm)[keyof typeof gitServerSecretForm];

const { sshKey, existingSecret } = gitServerSecretForm;

// The operator refuses secretRef for gerrit and marks a GitHub GitServer with nameSshKeySecret failed.
// It accepts secretRef for bitbucket; the Portal does not offer it.
const SECRET_FORMS_WITH_SECRET_REF: Record<GitProvider, readonly GitServerSecretForm[]> = {
  github: [existingSecret],
  gitlab: [sshKey, existingSecret],
  bitbucket: [sshKey],
  gerrit: [sshKey],
};

/** The secret forms of a new GitServer, the default first. */
export const getGitServerSecretForms = (
  provider: GitProvider,
  hasSecretRef: boolean
): readonly GitServerSecretForm[] => (hasSecretRef ? SECRET_FORMS_WITH_SECRET_REF[provider] : [sshKey]);

export const getGitServerSecretFormInUse = (spec: Pick<GitServer["spec"], "secretRef">): GitServerSecretForm =>
  spec.secretRef ? existingSecret : sshKey;

const { group, version, kind } = k8sGitServerConfig;

// Kubernetes names the OpenAPI v3 schema of a CRD <reversed group>.<version>.<kind>.
const GIT_SERVER_SCHEMA_KEY = `${group.split(".").reverse().join(".")}.${version}.${kind}`;

const secretRefSchema = z.object({
  components: z.object({
    schemas: z.object({
      [GIT_SERVER_SCHEMA_KEY]: z.object({
        properties: z.object({
          spec: z.object({ properties: z.object({ secretRef: z.object({}) }) }),
        }),
      }),
    }),
  }),
});

export const hasGitServerSecretRefField = (openApiDocument: unknown): boolean =>
  secretRefSchema.safeParse(openApiDocument).success;
