import { k8sApiError } from "@my-project/trpc/__mocks__/k8sApiError.js";
import { matchesSelector } from "./labelSelector.js";
import type { Json, K8sMock } from "./pipelineRunStores.js";

interface ResourceConfig {
  group: string;
  kind: string;
  pluralName: string;
}

interface KubeObject {
  kind: string;
  metadata: {
    name: string;
    namespace: string;
    labels?: Record<string, string>;
  };
}

type Verb = "get" | "list";

const CALLER = "system:serviceaccount:krci:krci-noperm";

function statusBody(code: number, reason: string, message: string): string {
  return JSON.stringify({
    kind: "Status",
    apiVersion: "v1",
    status: "Failure",
    message,
    reason,
    code,
  });
}

function qualified(config: ResourceConfig, name?: string): string {
  const resource = `${config.pluralName}.${config.group}`;
  return name === undefined ? resource : `${resource} "${name}"`;
}

const byName = (a: KubeObject, b: KubeObject) =>
  a.metadata.name < b.metadata.name ? -1 : 1;

/**
 * As the apiserver: RBAC answers 403 before the lookup, also for a name that does not exist;
 * a list is in name order (the etcd key order); a list with no `limit` is complete.
 */
export class FakeResources {
  callerHasRbac = true;
  forbiddenKinds = new Set<string>();
  faultStatus: number | undefined;
  private objects: KubeObject[] = [];

  add(...objects: Json[]): void {
    this.objects.push(...(objects as unknown as KubeObject[]));
  }

  remove(kind: string, name: string): void {
    this.objects = this.objects.filter(
      (object) => object.kind !== kind || object.metadata.name !== name
    );
  }

  install(k8s: K8sMock): void {
    k8s.getResource.mockImplementation(
      async (config: ResourceConfig, name: string, namespace: string) => {
        this.refuse("get", config, namespace, name);
        const found = this.objects.find(
          (object) =>
            object.kind === config.kind &&
            object.metadata.namespace === namespace &&
            object.metadata.name === name
        );
        if (!found) {
          throw k8sApiError(
            404,
            statusBody(404, "NotFound", `${qualified(config, name)} not found`)
          );
        }
        return structuredClone(found);
      }
    );
    k8s.listResource.mockImplementation(
      async (config: ResourceConfig, namespace: string, selector?: string) => {
        this.refuse("list", config, namespace);
        const items = this.objects
          .filter(
            (object) =>
              object.kind === config.kind &&
              object.metadata.namespace === namespace &&
              matchesSelector(object.metadata.labels, selector)
          )
          .sort(byName);
        return {
          apiVersion: `${config.group}/v1`,
          kind: `${config.kind}List`,
          items: structuredClone(items),
          metadata: { continue: "" },
        };
      }
    );
  }

  private refuse(
    verb: Verb,
    config: ResourceConfig,
    namespace: string,
    name?: string
  ): void {
    if (!this.callerHasRbac || this.forbiddenKinds.has(config.kind)) {
      throw k8sApiError(
        403,
        statusBody(
          403,
          "Forbidden",
          `${qualified(config, name)} is forbidden: User "${CALLER}" cannot ${verb} resource ` +
            `"${config.pluralName}" in API group "${config.group}" in the namespace "${namespace}"`
        )
      );
    }
    if (this.faultStatus !== undefined) {
      throw k8sApiError(
        this.faultStatus,
        statusBody(this.faultStatus, "", `${CALLER}: fault of the apiserver`)
      );
    }
  }
}

export interface CodebaseFixture {
  name: string;
  namespace?: string;
  type?: string;
  lang?: string;
  buildTool?: string;
  framework?: string;
  gitServer?: string;
  defaultBranch?: string;
  /** No value: the apiserver sets the CRD default `tekton`. */
  ciTool?: string;
  versioningType?: string;
  /** `null`: a Codebase just after create; the operator has not set a status yet. */
  status?: Json | null;
}

export function codebaseObject(codebase: CodebaseFixture): Json {
  const namespace = codebase.namespace ?? "edp";
  const type = codebase.type ?? "application";
  return {
    apiVersion: "v2.edp.epam.com/v1",
    kind: "Codebase",
    metadata: {
      name: codebase.name,
      namespace,
      uid: `uid-${codebase.name}`,
      creationTimestamp: "2026-12-10T09:17:00Z",
      labels: { "app.edp.epam.com/codebaseType": type },
    },
    spec: {
      buildTool: codebase.buildTool ?? "go",
      ciTool: codebase.ciTool ?? "tekton",
      defaultBranch: codebase.defaultBranch ?? "main",
      deploymentScript: "helm-chart",
      emptyProject: false,
      framework: codebase.framework ?? "gin",
      gitServer: codebase.gitServer ?? "gitlab",
      gitUrlPath: `/team/${codebase.name}`,
      lang: codebase.lang ?? "go",
      private: true,
      strategy: "create",
      type,
      versioning: { type: codebase.versioningType ?? "default" },
    },
    ...(codebase.status === null
      ? {}
      : {
          status: codebase.status ?? {
            action: "setup_deployment_templates",
            available: true,
            failureCount: 0,
            git: "templates_pushed",
            gitWebUrl: `https://git.example.com/team/${codebase.name}`,
            lastTimeUpdated: "2026-12-10T09:18:11Z",
            result: "success",
            status: "created",
            username: "system",
            value: "active",
          },
        }),
  };
}

export interface CodebaseBranchFixture {
  /** `metadata.name`, not the Git branch name. */
  name: string;
  project: string;
  branch: string;
  namespace?: string;
  /** `null`: no labels, a manifest before the operator reconciles it. */
  labelProject?: string | null;
  /** `null`: a CodebaseBranch with no `spec.pipelines`. */
  pipelines?: Record<string, string> | null;
  release?: boolean;
  /** No value: a Project with the versioning type `default` has no Branch version. */
  version?: string;
  /** `null`: a CodebaseBranch just after create; the operator has not set a status yet. */
  status?: Json | null;
}

export function codebaseBranchObject(branch: CodebaseBranchFixture): Json {
  const labelProject =
    branch.labelProject === undefined ? branch.project : branch.labelProject;
  return {
    apiVersion: "v2.edp.epam.com/v1",
    kind: "CodebaseBranch",
    metadata: {
      name: branch.name,
      namespace: branch.namespace ?? "edp",
      uid: `uid-${branch.name}`,
      creationTimestamp: "2026-12-10T09:15:00Z",
      ...(labelProject === null
        ? {}
        : {
            labels: {
              "app.edp.epam.com/branch-hash": "102a6837de10ee06",
              "app.edp.epam.com/codebase": labelProject,
              "app.edp.epam.com/codebaseName": labelProject,
            },
          }),
    },
    spec: {
      branchName: branch.branch,
      codebaseName: branch.project,
      fromCommit: "",
      ...(branch.pipelines === null
        ? {}
        : {
            pipelines: branch.pipelines ?? {
              build: "gitlab-go-gin-app-build-default",
              review: "gitlab-go-gin-app-review",
            },
          }),
      release: branch.release ?? false,
      ...(branch.version === undefined ? {} : { version: branch.version }),
    },
    ...(branch.status === null
      ? {}
      : {
          status: branch.status ?? {
            action: "ci_configuration",
            build: "0",
            failureCount: 0,
            git: "branch-created",
            lastTimeUpdated: "2026-12-10T09:15:39Z",
            result: "success",
            status: "created",
            username: "system",
            value: "active",
          },
        }),
  };
}
