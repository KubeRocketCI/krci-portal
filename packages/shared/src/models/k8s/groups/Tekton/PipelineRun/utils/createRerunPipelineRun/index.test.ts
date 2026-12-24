import { v4 as uuidv4 } from "uuid";
import { normalizeHistoryPipelineRun } from "../../../../../../tektonResults/adapters.js";
import { createRerunPipelineRun } from "./index.js";
import { PipelineRun } from "../../types.js";
import { vi, Mock, describe, expect, it } from "vitest";

vi.mock("uuid", () => ({
  v4: vi.fn(),
}));

const MOCKED_UUID = "1234";
(uuidv4 as Mock).mockReturnValue(MOCKED_UUID);

describe("testing createRerunPipelineRun", () => {
  it.each(["live store", "run history"] as const)(
    "copies a Rerun from the %s without losing its Source run name",
    (store) => {
      const source = {
        apiVersion: "tekton.dev/v1",
        kind: "PipelineRun",
        metadata: {
          name: "r-deploy-shop-dev-k9m2",
          namespace: "edp",
          uid: "source-uid",
          resourceVersion: "42",
          creationTimestamp: "2026-12-10T10:00:00Z",
          labels: {
            "dashboard.tekton.dev/rerunOf": "deploy-shop-dev",
            "app.edp.epam.com/pipelinetype": "deploy",
            "app.edp.epam.com/codebase": "shop",
            "app.edp.epam.com/codebasebranch": "shop-main",
            "app.edp.epam.com/cdpipeline": "shop",
            "app.edp.epam.com/cdstage": "shop-dev",
            "tekton.dev/pipeline": "deploy",
            "triggers.tekton.dev/trigger": "release",
          },
          annotations: {
            "results.tekton.dev/result": "edp/results/res",
            "results.tekton.dev/record": "edp/results/res/records/run",
            "results.tekton.dev/log": "edp/results/res/logs/run",
            "results.tekton.dev/resultAnnotations": '{"app.edp.epam.com/git-branch":"main"}',
            "tekton.dev/v1beta1TaskRuns": "{}",
            "tekton.dev/v1beta1Resources": "{}",
            "kubectl.kubernetes.io/last-applied-configuration": "{}",
            "app.edp.epam.com/queue-cancel-reason": "user-cancelled",
            "app.edp.epam.com/pipeline-reported": "true",
            "app.edp.epam.com/queue": "deploy",
            "app.edp.epam.com/queue-lane": "shop-dev",
            "app.edp.epam.com/queue-admitted-at": "2026-12-10T10:00:00Z",
          },
        },
        spec: {
          pipelineRef: { name: "deploy" },
          params: [{ name: "CDSTAGE", value: "dev" }],
          workspaces: [{ name: "settings", configMap: { name: "settings" } }],
          status: "CancelledRunFinally",
        },
        status: { completionTime: "2026-12-10T10:01:00Z" },
      } satisfies PipelineRun;
      const original = store === "run history" ? normalizeHistoryPipelineRun(source) : source;
      const before = structuredClone(original);

      const rerun = createRerunPipelineRun(original);

      expect(rerun.metadata).toEqual({
        name: "r-deploy-shop-dev-k9m2-1234",
        namespace: "edp",
        labels: {
          "dashboard.tekton.dev/rerunOf": "r-deploy-shop-dev-k9m2",
          "app.edp.epam.com/pipelinetype": "deploy",
          "app.edp.epam.com/codebase": "shop",
          "app.edp.epam.com/codebasebranch": "shop-main",
          "app.edp.epam.com/cdpipeline": "shop",
          "app.edp.epam.com/cdstage": "shop-dev",
        },
        annotations: {
          "results.tekton.dev/resultAnnotations": '{"app.edp.epam.com/git-branch":"main"}',
          "tekton.dev/v1beta1Resources": "{}",
          "app.edp.epam.com/queue": "deploy",
          "app.edp.epam.com/queue-lane": "shop-dev",
          "app.edp.epam.com/queue-admitted-at": "2026-12-10T10:00:00Z",
        },
      });
      expect(rerun.spec).toEqual({
        pipelineRef: { name: "deploy" },
        params: [{ name: "CDSTAGE", value: "dev" }],
        workspaces: [{ name: "settings", configMap: { name: "settings" } }],
      });
      expect(rerun).not.toHaveProperty("status");
      expect(rerun.spec).not.toHaveProperty("status");
      expect(original).toStrictEqual(before);
    }
  );

  it("should return a new pipeline run instance with the correct name", () => {
    const object = createRerunPipelineRun({
      apiVersion: "tekton.dev/v1",
      kind: "PipelineRun",
      // @ts-ignore
      metadata: {
        annotations: {
          "argocd.argoproj.io/compare-options": "IgnoreExtraneous",
          "results.tekton.dev/result": "krci/results/5187e897-8686-42e3-8fbf-1cc0de1b83b7",
          "results.tekton.dev/record": "krci/results/5187e897-8686-42e3-8fbf-1cc0de1b83b7/records/abc123",
          "results.tekton.dev/log": "krci/results/5187e897-8686-42e3-8fbf-1cc0de1b83b7/logs/def456",
          "results.tekton.dev/resultAnnotations": JSON.stringify({
            "app.edp.epam.com/git-branch": "main",
            "app.edp.epam.com/git-author": "test-user",
            "app.edp.epam.com/git-change-number": "#270",
          }),
        },
        name: `build-test-codebase-name-test-codebase-branch-name-very-lo-${MOCKED_UUID}`,
        labels: {
          "app.edp.epam.com/codebase": "test-codebase-name",
          "app.edp.epam.com/codebasebranch": "test-codebase-name-test-codebase-branch-name-very-long-long-name",
          "app.edp.epam.com/pipelinetype": "build",
          "tekton.dev/pipeline": "test-build-pipeline",
          "triggers.tekton.dev/trigger": "github-review",
          "triggers.tekton.dev/eventlistener": "edp-github",
          "triggers.tekton.dev/triggers-eventid": "5187e897-8686-42e3-8fbf-1cc0de1b83b7",
        },
      },
      spec: {
        params: [
          {
            name: "git-source-url",
            value: "ssh://test-git-user@test-git-host:123/test-git-url-path",
          },
          {
            name: "git-source-revision",
            value: "test-codebase-branch-name",
          },
          { name: "CODEBASE_NAME", value: "test-codebase-name" },
          {
            name: "CODEBASEBRANCH_NAME",
            value: "test-codebase-name-test-codebase-branch-name-very-long-long-name",
          },
          { name: "changeNumber", value: "1" },
          { name: "patchsetNumber", value: "1" },
          { name: "TICKET_NAME_PATTERN", value: "" },
          { name: "COMMIT_MESSAGE_PATTERN", value: "" },
          { name: "COMMIT_MESSAGE", value: "" },
          { name: "JIRA_ISSUE_METADATA_PAYLOAD", value: "" },
          { name: "JIRA_SERVER", value: "" },
          { name: "gitfullrepositoryname", value: "test-git-url-path" },
        ],
        pipelineRef: { name: "test-build-pipeline" },
        taskRunTemplate: { serviceAccountName: "tekton" },
        workspaces: [
          // @ts-ignore
          {
            name: "shared-workspace",
            subPath: "codebase",
            volumeClaimTemplate: {
              spec: {
                accessModes: ["ReadWriteOnce"],
                resources: { requests: { storage: "5Gi" } },
              },
            },
          },
          // @ts-ignore
          { name: "ssh-creds", secret: { secretName: "secretName" } },
          // @ts-ignore
          {
            name: "settings",
            configMap: { name: "custom-test-build-tool-settings" },
          },
        ],
      },
    });

    expect(object).toEqual({
      apiVersion: "tekton.dev/v1",
      kind: "PipelineRun",
      metadata: {
        annotations: {
          "argocd.argoproj.io/compare-options": "IgnoreExtraneous",
          "results.tekton.dev/resultAnnotations": JSON.stringify({
            "app.edp.epam.com/git-branch": "main",
            "app.edp.epam.com/git-author": "test-user",
            "app.edp.epam.com/git-change-number": "#270",
          }),
        },
        name: "r-build-test-codebase-name-test-codebase-branch-name-very-1234",
        labels: {
          "app.edp.epam.com/codebase": "test-codebase-name",
          "app.edp.epam.com/codebasebranch": "test-codebase-name-test-codebase-branch-name-very-long-long-name",
          "app.edp.epam.com/pipelinetype": "build",
          "dashboard.tekton.dev/rerunOf": "build-test-codebase-name-test-codebase-branch-name-very-lo-1234",
        },
      },
      spec: {
        params: [
          {
            name: "git-source-url",
            value: "ssh://test-git-user@test-git-host:123/test-git-url-path",
          },
          {
            name: "git-source-revision",
            value: "test-codebase-branch-name",
          },
          { name: "CODEBASE_NAME", value: "test-codebase-name" },
          {
            name: "CODEBASEBRANCH_NAME",
            value: "test-codebase-name-test-codebase-branch-name-very-long-long-name",
          },
          { name: "changeNumber", value: "1" },
          { name: "patchsetNumber", value: "1" },
          { name: "TICKET_NAME_PATTERN", value: "" },
          { name: "COMMIT_MESSAGE_PATTERN", value: "" },
          { name: "COMMIT_MESSAGE", value: "" },
          { name: "JIRA_ISSUE_METADATA_PAYLOAD", value: "" },
          { name: "JIRA_SERVER", value: "" },
          { name: "gitfullrepositoryname", value: "test-git-url-path" },
        ],
        pipelineRef: { name: "test-build-pipeline" },
        taskRunTemplate: { serviceAccountName: "tekton" },
        workspaces: [
          {
            name: "shared-workspace",
            subPath: "codebase",
            volumeClaimTemplate: {
              spec: {
                accessModes: ["ReadWriteOnce"],
                resources: { requests: { storage: "5Gi" } },
              },
            },
          },
          { name: "ssh-creds", secret: { secretName: "secretName" } },
          {
            name: "settings",
            configMap: { name: "custom-test-build-tool-settings" },
          },
          { name: "git-creds", secret: { secretName: "secretName" } },
        ],
      },
    });
  });

  it.each([
    ["a dot", `${"a".repeat(55)}.${"b".repeat(4)}`, `r-${"a".repeat(55)}-${MOCKED_UUID}`],
    ["a dash", `${"a".repeat(55)}-${"b".repeat(4)}`, `r-${"a".repeat(55)}-${MOCKED_UUID}`],
    ["two dashes", `${"a".repeat(54)}--${"b".repeat(4)}`, `r-${"a".repeat(54)}-${MOCKED_UUID}`],
    ["a dot inside the cut label", `${"a".repeat(53)}.b-c`, `r-${"a".repeat(53)}.b-${MOCKED_UUID}`],
    ["a long run of dashes", `${"a".repeat(6)}${"-".repeat(246)}b`, `r-${"a".repeat(6)}-${MOCKED_UUID}`],
    ["a separator inside a label", `run.site-name`, `r-run.site-name-${MOCKED_UUID}`],
  ])("should give a valid name when the cut of the Source run name ends with %s", (_, sourceName, expected) => {
    const object = createRerunPipelineRun({
      apiVersion: "tekton.dev/v1",
      kind: "PipelineRun",
      metadata: { name: sourceName, namespace: "edp" },
      spec: { pipelineRef: { name: "test-build-pipeline" } },
    } as unknown as PipelineRun);

    expect(object.metadata.name).toBe(expected);
    expect(object.metadata.name).toMatch(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/);
  });

  it("should not carry over the queue-cancel-reason annotation of the stopped run", () => {
    const object = createRerunPipelineRun({
      apiVersion: "tekton.dev/v1",
      kind: "PipelineRun",
      metadata: {
        name: "test-pipeline-run",
        namespace: "edp",
        annotations: { "app.edp.epam.com/queue-cancel-reason": "user-cancelled" },
      },
      spec: {
        pipelineRef: { name: "test-build-pipeline" },
        status: "CancelledRunFinally",
      },
    } as unknown as PipelineRun);

    expect(object.metadata.annotations).not.toHaveProperty("app.edp.epam.com/queue-cancel-reason");
  });

  it("should not carry over the pipeline-reported annotation of the original run", () => {
    const object = createRerunPipelineRun({
      apiVersion: "tekton.dev/v1",
      kind: "PipelineRun",
      metadata: {
        name: "test-pipeline-run",
        namespace: "edp",
        annotations: { "app.edp.epam.com/pipeline-reported": "true", "keep/me": "yes" },
      },
      spec: {
        pipelineRef: { name: "test-build-pipeline" },
      },
    } as unknown as PipelineRun);

    expect(object.metadata.annotations).not.toHaveProperty("app.edp.epam.com/pipeline-reported");
    expect(object.metadata.annotations).toHaveProperty("keep/me", "yes");
  });

  // Losing tekton.dev/pipeline off the cached run blanks the Pipeline name on the
  // details page that rendered the menu.
  it("should not mutate the labels or annotations of the original pipeline run", () => {
    const original = {
      apiVersion: "tekton.dev/v1",
      kind: "PipelineRun",
      metadata: {
        name: "test-pipeline-run",
        namespace: "edp",
        labels: {
          "tekton.dev/pipeline": "test-build-pipeline",
          "app.edp.epam.com/codebase": "test-codebase",
        },
        annotations: {
          "app.edp.epam.com/queue-cancel-reason": "user-cancelled",
          "argocd.argoproj.io/compare-options": "IgnoreExtraneous",
        },
      },
      spec: {
        pipelineRef: { name: "test-build-pipeline" },
      },
    } as unknown as PipelineRun;

    createRerunPipelineRun(original);

    expect(original.metadata.labels).toEqual({
      "tekton.dev/pipeline": "test-build-pipeline",
      "app.edp.epam.com/codebase": "test-codebase",
    });
    expect(original.metadata.annotations).toEqual({
      "app.edp.epam.com/queue-cancel-reason": "user-cancelled",
      "argocd.argoproj.io/compare-options": "IgnoreExtraneous",
    });
  });

  describe("Git credentials workspace", () => {
    const runWith = (workspaces: unknown[]) =>
      ({
        apiVersion: "tekton.dev/v1",
        kind: "PipelineRun",
        metadata: { name: "build-app-main-abcd", namespace: "edp" },
        spec: { pipelineRef: { name: "gitlab-npm-app-build-default" }, workspaces },
      }) as unknown as PipelineRun;

    const sharedWorkspace = { name: "shared-workspace", subPath: "codebase", volumeClaimTemplate: { spec: {} } };

    it("binds git-creds to the secret of ssh-creds for a run of edp-tekton 0.30.0", () => {
      const rerun = createRerunPipelineRun(
        runWith([sharedWorkspace, { name: "ssh-creds", secret: { secretName: "ci-gitlab" } }])
      );

      expect(rerun.spec.workspaces).toEqual([
        sharedWorkspace,
        { name: "ssh-creds", secret: { secretName: "ci-gitlab" } },
        { name: "git-creds", secret: { secretName: "ci-gitlab" } },
      ]);
    });

    it.each([
      {
        case: "a run that binds git-creds",
        workspaces: [sharedWorkspace, { name: "git-creds", secret: { secretName: "ci-gitlab" } }],
      },
      {
        case: "a run that binds both names",
        workspaces: [
          { name: "ssh-creds", secret: { secretName: "ci-old" } },
          { name: "git-creds", secret: { secretName: "ci-new" } },
        ],
      },
      { case: "a run with no Git credentials workspace", workspaces: [sharedWorkspace] },
    ])("keeps the workspaces of $case", ({ workspaces }) => {
      expect(createRerunPipelineRun(runWith(workspaces)).spec.workspaces).toEqual(workspaces);
    });

    it("keeps a run with no workspaces", () => {
      const run = runWith([]);
      delete run.spec.workspaces;

      expect(createRerunPipelineRun(run).spec).toEqual({ pipelineRef: { name: "gitlab-npm-app-build-default" } });
    });

    it("does not change the workspaces of the original run", () => {
      const original = runWith([{ name: "ssh-creds", secret: { secretName: "ci-gitlab" } }]);

      createRerunPipelineRun(original);

      expect(original.spec.workspaces).toEqual([{ name: "ssh-creds", secret: { secretName: "ci-gitlab" } }]);
    });
  });
});
