import {
  createGitServerDraft,
  createGitServerSecretDraft,
  editGitServer,
  editGitServerSecret,
  getGitServerSecretForms,
  gitProvider,
  gitServerSecretForm,
  k8sGitServerConfig,
  k8sResourceNameSchema,
  k8sSecretConfig,
  secretRefGitServerInputSchema,
  sshGitServerInputSchema,
  z,
} from "@my-project/shared";
import type { GitServer, Secret } from "@my-project/shared";
import {
  createManageIntegrationProcedure,
  currentResourceSchema,
  integrationInputBaseSchema,
} from "../utils/createManageIntegrationProcedure/index.js";

const secretInputSchema = z.discriminatedUnion("gitProvider", [
  z.object({
    gitProvider: z.literal(gitProvider.bitbucket),
    sshPrivateKey: z.string(),
    token: z.string(),
    currentResource: currentResourceSchema,
  }),
  z.object({
    gitProvider: z.literal(gitProvider.github),
    sshPrivateKey: z.string(),
    token: z.string(),
    currentResource: currentResourceSchema,
  }),
  z.object({
    gitProvider: z.literal(gitProvider.gitlab),
    sshPrivateKey: z.string(),
    token: z.string(),
    currentResource: currentResourceSchema,
  }),
  z.object({
    gitProvider: z.literal(gitProvider.gerrit),
    sshPrivateKey: z.string(),
    sshPublicKey: z.string(),
    currentResource: currentResourceSchema,
  }),
]);

const gitServerSliceShape = { name: z.string(), currentResource: currentResourceSchema };

const sshGitServerSliceSchema = sshGitServerInputSchema.extend({
  ...gitServerSliceShape,
  nameSshKeySecret: k8sResourceNameSchema,
});

const manageGitServerIntegrationInputSchema = integrationInputBaseSchema
  .extend({
    dirtyFields: z.object({
      gitServer: z.boolean(),
      secret: z.boolean(),
    }),
    gitServer: z.union([sshGitServerSliceSchema, secretRefGitServerInputSchema.extend(gitServerSliceShape)]),
    secret: secretInputSchema.optional(),
  })
  .refine(({ gitServer, secret }) => "secretRef" in gitServer === (secret === undefined), {
    message: "A GitServer with nameSshKeySecret takes a secret. A GitServer with secretRef takes none.",
    path: ["secret"],
  })
  .refine(
    ({ mode, gitServer }) =>
      mode === "edit" ||
      !("secretRef" in gitServer) ||
      getGitServerSecretForms(gitServer.gitProvider, true).includes(gitServerSecretForm.existingSecret),
    { message: "A new GitServer of this provider takes no secretRef.", path: ["gitServer", "secretRef"] }
  );

export type ManageGitServerIntegrationInput = z.infer<typeof manageGitServerIntegrationInputSchema>;

type GitServerSecretSlice = z.infer<typeof secretInputSchema>;
type GitServerSlice = ManageGitServerIntegrationInput["gitServer"];

const gitServerSecretKeys = (secret: GitServerSecretSlice) =>
  secret.gitProvider === gitProvider.gerrit
    ? { gitProvider: secret.gitProvider, sshPrivateKey: secret.sshPrivateKey, sshPublicKey: secret.sshPublicKey }
    : { gitProvider: secret.gitProvider, sshPrivateKey: secret.sshPrivateKey, token: secret.token };

const gitServerSpec = ({ name: _name, currentResource: _currentResource, ...spec }: GitServerSlice) => spec;

export const k8sManageGitServerIntegrationProcedure = createManageIntegrationProcedure({
  inputSchema: manageGitServerIntegrationInputSchema,
  label: "Git Server integration",
  steps: [
    {
      // An edit of an existing GitServer may still have to create the SSH secret for the first time.
      branchOn: "currentResource",
      key: "secret",
      resourceConfig: k8sSecretConfig,
      // Reads the gitServer slice regardless of its dirty flag; the client always sends it whole.
      createDraft: (secret, input) =>
        createGitServerSecretDraft({
          ...gitServerSecretKeys(secret),
          // The input refinement gives a secret only to a GitServer with nameSshKeySecret.
          secretName: (input.gitServer as z.infer<typeof sshGitServerSliceSchema>).nameSshKeySecret,
        }) as Secret,
      edit: (currentResource: Secret, secret) => editGitServerSecret(currentResource, gitServerSecretKeys(secret)),
    },
    {
      key: "gitServer",
      resourceConfig: k8sGitServerConfig,
      createDraft: (gitServer) =>
        createGitServerDraft({ name: gitServer.name, ...gitServerSpec(gitServer) }) as GitServer,
      edit: (currentResource: GitServer, gitServer) => editGitServer(currentResource, gitServerSpec(gitServer)),
    },
  ],
});
