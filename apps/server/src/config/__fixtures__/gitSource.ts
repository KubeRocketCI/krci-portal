export function gitTriggerTemplate(
  name: string,
  workspace: string,
  secretName: string
) {
  return {
    metadata: { name, namespace: "edp" },
    spec: {
      resourcetemplates: [
        {
          apiVersion: "tekton.dev/v1",
          kind: "PipelineRun",
          metadata: { generateName: "run-", labels: {} },
          spec: {
            pipelineRef: { name: "build" },
            params: [
              {
                name: "git-source-url",
                value: "$(tt.params.gitrepositoryurl)",
              },
              { name: "CODEBASE_NAME", value: "$(tt.params.codebase)" },
            ],
            workspaces: [{ name: workspace, secret: { secretName } }],
          },
        },
      ],
    },
  };
}

export const SSH_GIT_SERVER = {
  gitUser: "git",
  sshPort: 22,
  nameSshKeySecret: "ci-git",
};
export const HTTPS_GIT_SERVER = { secretRef: { name: "git-token" } };

export function gitServerOf(
  name: string,
  gitHost: string,
  spec: Record<string, unknown>
) {
  return {
    metadata: { name, namespace: "edp" },
    spec: { gitHost, gitProvider: name, httpsPort: 443, ...spec },
  };
}
