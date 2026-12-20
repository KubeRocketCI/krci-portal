import {
  compareNames,
  getStageResourceName,
  stageLabels,
} from "@my-project/shared";
import { k8sApiError } from "@my-project/trpc/__mocks__/k8sApiError.js";
import { invalidSelectorValue, matchesSelector } from "./labelSelector.js";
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

type Verb = "get" | "list" | "create";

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
  compareNames(a.metadata.name, b.metadata.name);

/**
 * As the apiserver: RBAC answers 403 before the lookup, also for a name that does not exist;
 * a list is in name order (the etcd key order); a list with no `limit` is complete;
 * a create of a name in use is 409, a create of a CodebaseBranch with the Project and Git branch name of another
 * is 403 (the webhook of the codebase operator), and a created object has no status.
 */
export class FakeResources {
  callerHasRbac = true;
  forbiddenKinds = new Set<string>();
  /** Plural names of the resources that the Caller cannot create: the access review and the create both refuse. */
  createDenied = new Set<string>();
  /** A list of the kind: its first item and a `continue` token, as a list read with a `limit`. */
  truncatedKinds = new Set<string>();
  faultStatus: number | undefined;
  faultKinds = new Map<string, number>();
  private objects: KubeObject[] = [];

  add(...objects: Json[]): void {
    this.objects.push(...(objects as unknown as KubeObject[]));
  }

  remove(kind: string, name: string): void {
    this.objects = this.objects.filter(
      (object) => object.kind !== kind || object.metadata.name !== name
    );
  }

  objectsOf(kind: string): Json[] {
    return structuredClone(
      this.objects.filter((object) => object.kind === kind)
    ) as unknown as Json[];
  }

  install(k8s: K8sMock): void {
    k8s.checkSelfSubjectAccess?.mockImplementation(
      async (attributes: { verb: string; resource: string }) => {
        if (this.faultStatus === 401) {
          throw k8sApiError(
            401,
            statusBody(401, "Unauthorized", "Unauthorized")
          );
        }
        return (
          this.callerHasRbac &&
          !(
            attributes.verb === "create" &&
            this.createDenied.has(attributes.resource)
          )
        );
      }
    );
    k8s.createResource?.mockImplementation(
      async (
        config: ResourceConfig,
        namespace: string,
        body: { kind: string; metadata: { name: string } }
      ) => {
        this.refuse("create", config, namespace);
        if (this.createDenied.has(config.pluralName)) {
          throw k8sApiError(
            403,
            statusBody(
              403,
              "Forbidden",
              `${qualified(config)} is forbidden: User "${CALLER}" cannot create resource ` +
                `"${config.pluralName}" in API group "${config.group}" in the namespace "${namespace}"`
            )
          );
        }
        if (this.hasBranchOfGitBranch(body, namespace)) {
          throw k8sApiError(
            403,
            statusBody(
              403,
              "Forbidden",
              'admission webhook "vcodebasebranch.kb.io" denied the request: ' +
                "CodebaseBranch CR with the same codebase name and branch name already exists"
            )
          );
        }
        if (
          this.objects.some(
            (object) =>
              object.kind === config.kind &&
              object.metadata.namespace === namespace &&
              object.metadata.name === body.metadata.name
          )
        ) {
          throw k8sApiError(
            409,
            statusBody(
              409,
              "AlreadyExists",
              `${qualified(config, body.metadata.name)} already exists`
            )
          );
        }
        const created = structuredClone(body) as unknown as KubeObject;
        created.metadata = {
          ...created.metadata,
          namespace,
          uid: `uid-${body.metadata.name}`,
          creationTimestamp: "2026-12-10T10:00:00Z",
        } as KubeObject["metadata"];
        this.objects.push(created);
        return structuredClone(created);
      }
    );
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
        const items = this.matching(config, namespace, selector);
        const truncated = this.truncatedKinds.has(config.kind);
        return {
          apiVersion: `${config.group}/v1`,
          kind: `${config.kind}List`,
          items: structuredClone(truncated ? items.slice(0, 1) : items),
          metadata: {
            continue: truncated ? "eyJ2IjoibWV0YS5rOHMuaW8vdjEifQ" : "",
          },
        };
      }
    );
    k8s.listAllResources?.mockImplementation(
      async (config: ResourceConfig, namespace: string, selector?: string) => {
        this.refuse("list", config, namespace);
        return {
          apiVersion: `${config.group}/v1`,
          kind: `${config.kind}List`,
          items: structuredClone(this.matching(config, namespace, selector)),
          metadata: {},
        };
      }
    );
  }

  private matching(
    config: ResourceConfig,
    namespace: string,
    selector?: string
  ): KubeObject[] {
    const invalid = invalidSelectorValue(selector);
    if (invalid !== undefined) {
      throw k8sApiError(
        400,
        statusBody(
          400,
          "BadRequest",
          `Unable to find "${config.group}/v1, Resource=${config.pluralName}" that match label selector "${selector}", field selector "": ` +
            `unable to parse requirement: values[0]: Invalid value: "${invalid}"`
        )
      );
    }
    return this.objects
      .filter(
        (object) =>
          object.kind === config.kind &&
          object.metadata.namespace === namespace &&
          matchesSelector(object.metadata.labels, selector)
      )
      .sort(byName);
  }

  private hasBranchOfGitBranch(
    body: { kind: string },
    namespace: string
  ): boolean {
    if (body.kind !== "CodebaseBranch") return false;
    const spec = (
      body as unknown as {
        spec: { codebaseName: string; branchName: string };
      }
    ).spec;
    return this.objects.some((object) => {
      const existing = (
        object as unknown as {
          spec?: { codebaseName?: string; branchName?: string };
        }
      ).spec;
      return (
        object.kind === "CodebaseBranch" &&
        object.metadata.namespace === namespace &&
        existing?.codebaseName === spec.codebaseName &&
        existing?.branchName === spec.branchName
      );
    });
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
    const fault = this.faultKinds.get(config.kind) ?? this.faultStatus;
    if (fault !== undefined) {
      throw k8sApiError(
        fault,
        statusBody(fault, "", `${CALLER}: fault of the apiserver`)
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

export interface CDPipelineFixture {
  name: string;
  namespace?: string;
  applications?: string[];
  applicationsToPromote?: string[];
  inputDockerStreams?: string[];
  /** No value: the field is absent, as the operator CRD has `omitempty`. */
  description?: string;
  /** `null`: a CDPipeline just after create; the operator has not set a status yet. */
  status?: Json | null;
}

export function cdPipelineObject(cdPipeline: CDPipelineFixture): Json {
  const applications = cdPipeline.applications ?? ["go-app"];
  return {
    apiVersion: "v2.edp.epam.com/v1",
    kind: "CDPipeline",
    metadata: {
      name: cdPipeline.name,
      namespace: cdPipeline.namespace ?? "edp",
      uid: `uid-${cdPipeline.name}`,
      creationTimestamp: "2026-12-11T09:30:41Z",
      finalizers: ["edp.epam.com/ownedStages"],
    },
    spec: {
      applications,
      applicationsToPromote: cdPipeline.applicationsToPromote ?? applications,
      deploymentType: "container",
      ...(cdPipeline.description === undefined
        ? {}
        : { description: cdPipeline.description }),
      inputDockerStreams:
        cdPipeline.inputDockerStreams ??
        applications.map((app) => `${app}-main`),
      name: cdPipeline.name,
    },
    ...(cdPipeline.status === null
      ? {}
      : {
          status: cdPipeline.status ?? {
            action: "setup_initial_structure",
            available: true,
            last_time_updated: "2026-12-11T09:30:42Z",
            result: "success",
            status: "created",
            username: "system",
            value: "active",
          },
        }),
  };
}

export interface StageFixture {
  deployment: string;
  environment: string;
  order: number;
  namespace?: string;
  /** No value: the name that the Portal gives. */
  resourceName?: string;
  /** No value: the label names `deployment`. `null`: no labels, a manifest before the operator reconciles it. */
  labelDeployment?: string | null;
  /** `spec.clusterName`. No value: the CRD default `in-cluster`. */
  cluster?: string;
  /** `spec.namespace`. No value: `edp-<resource name>`. */
  targetNamespace?: string;
  /** No value: the CRD default `Manual`. */
  triggerType?: string;
  /** No value: the CRD default `deploy`. */
  triggerTemplate?: string;
  /** No value: the field is absent, as the operator CRD has `omitempty`. */
  cleanTemplate?: string;
  /** No value: one manual gate. */
  qualityGates?: Json[];
  /** `null`: a Stage just after create; the operator has not set a status yet. */
  status?: Json | null;
}

export function stageObject(stage: StageFixture): Json {
  const name =
    stage.resourceName ??
    getStageResourceName(stage.deployment, stage.environment);
  const labelDeployment =
    stage.labelDeployment === undefined
      ? stage.deployment
      : stage.labelDeployment;
  return {
    apiVersion: "v2.edp.epam.com/v1",
    kind: "Stage",
    metadata: {
      name,
      namespace: stage.namespace ?? "edp",
      uid: `uid-${name}`,
      creationTimestamp: "2026-12-11T09:30:41Z",
      finalizers: ["envLabelDeletion"],
      ...(labelDeployment === null
        ? {}
        : { labels: { [stageLabels.cdPipeline]: labelDeployment } }),
      ownerReferences: [
        {
          apiVersion: "v2.edp.epam.com/v1",
          blockOwnerDeletion: true,
          controller: true,
          kind: "CDPipeline",
          name: stage.deployment,
          uid: `uid-${stage.deployment}`,
        },
      ],
    },
    spec: {
      cdPipeline: stage.deployment,
      ...(stage.cleanTemplate === undefined
        ? {}
        : { cleanTemplate: stage.cleanTemplate }),
      clusterName: stage.cluster ?? "in-cluster",
      description: `${stage.environment} environment`,
      name: stage.environment,
      namespace: stage.targetNamespace ?? `edp-${name}`,
      order: stage.order,
      qualityGates: stage.qualityGates ?? [
        {
          autotestName: null,
          branchName: null,
          qualityGateType: "manual",
          stepName: "manual",
        },
      ],
      source: { library: {}, type: "default" },
      triggerTemplate: stage.triggerTemplate ?? "deploy",
      triggerType: stage.triggerType ?? "Manual",
    },
    ...(stage.status === null
      ? {}
      : {
          status: stage.status ?? {
            action: "accept_cd_stage_registration",
            available: true,
            last_time_updated: "2026-12-11T09:31:12Z",
            result: "success",
            status: "created",
            username: "system",
            value: "active",
          },
        }),
  };
}

export interface TriggerTemplateFixture {
  name: string;
  namespace?: string;
  /** `spec.pipelineRef.name` of the resource template. No value: the TriggerTemplate name. `null`: no `pipelineRef`. */
  pipeline?: string | null;
}

/** The shape of the edp-tekton CD TriggerTemplates (`deploy`, `clean`, `deploy-with-approve`). */
export function triggerTemplateObject(template: TriggerTemplateFixture): Json {
  const pipeline =
    template.pipeline === undefined ? template.name : template.pipeline;
  return {
    apiVersion: "triggers.tekton.dev/v1beta1",
    kind: "TriggerTemplate",
    metadata: {
      name: template.name,
      namespace: template.namespace ?? "edp",
      uid: `uid-${template.name}`,
    },
    spec: {
      params: [{ name: "CDPIPELINE" }, { name: "CDSTAGE" }],
      resourcetemplates: [
        {
          apiVersion: "tekton.dev/v1",
          kind: "PipelineRun",
          metadata: {
            generateName: `${template.name}-$(tt.params.CDPIPELINE)-$(tt.params.CDSTAGE)-`,
            labels: {
              "app.edp.epam.com/cdpipeline": "$(tt.params.CDPIPELINE)",
              "app.edp.epam.com/cdstage":
                "$(tt.params.CDPIPELINE)-$(tt.params.CDSTAGE)",
            },
          },
          spec: {
            ...(pipeline === null ? {} : { pipelineRef: { name: pipeline } }),
            params: [{ name: "CDSTAGE", value: "$(tt.params.CDSTAGE)" }],
          },
        },
      ],
    },
  };
}

export interface DeployTriggerTemplateFixture {
  name: string;
  namespace?: string;
  resourceTemplate?: false | Json;
}

/** The edp-tekton TriggerTemplate `deploy` (`charts/pipelines-library/templates/triggers/cd/deploy.yaml`). */
export function deployTriggerTemplateObject(
  template: DeployTriggerTemplateFixture
): Json {
  return {
    apiVersion: "triggers.tekton.dev/v1beta1",
    kind: "TriggerTemplate",
    metadata: {
      name: template.name,
      namespace: template.namespace ?? "edp",
      uid: `uid-${template.name}`,
      labels: { "app.edp.epam.com/pipelinetype": "deploy" },
    },
    spec: {
      params: [
        { name: "CDPIPELINE" },
        { name: "CDSTAGE" },
        { name: "APPLICATIONS_PAYLOAD" },
        { name: "KUBECONFIG_SECRET_NAME" },
      ],
      resourcetemplates:
        template.resourceTemplate === false
          ? []
          : typeof template.resourceTemplate === "object"
            ? [template.resourceTemplate]
            : [
                {
                  apiVersion: "tekton.dev/v1",
                  kind: "PipelineRun",
                  metadata: {
                    generateName:
                      "deploy-$(tt.params.CDPIPELINE)-$(tt.params.CDSTAGE)-",
                    labels: {
                      "app.edp.epam.com/cdpipeline": "$(tt.params.CDPIPELINE)",
                      "app.edp.epam.com/cdstage":
                        "$(tt.params.CDPIPELINE)-$(tt.params.CDSTAGE)",
                      "app.edp.epam.com/pipelinetype": "deploy",
                    },
                    annotations: {
                      "argocd.argoproj.io/compare-options": "IgnoreExtraneous",
                    },
                  },
                  spec: {
                    taskRunTemplate: { serviceAccountName: "tekton-cd" },
                    pipelineRef: { name: template.name },
                    params: [
                      {
                        name: "APPLICATIONS_PAYLOAD",
                        value: "$(tt.params.APPLICATIONS_PAYLOAD)",
                      },
                      { name: "CDSTAGE", value: "$(tt.params.CDSTAGE)" },
                      { name: "CDPIPELINE", value: "$(tt.params.CDPIPELINE)" },
                      {
                        name: "KUBECONFIG_SECRET_NAME",
                        value: "$(tt.params.KUBECONFIG_SECRET_NAME)",
                      },
                    ],
                    timeouts: { pipeline: "1h00m0s" },
                  },
                },
              ],
    },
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
  /** `condition`: the only entry of `status.conditions`; ignored when `status` is set. */
  staleMark?: { label?: boolean; condition?: Json };
}

/** As `MarkAction` of edp-codebase-operator (`controllers/codebasebranch/stalecheck/action.go`): static messages; a retained Branch names its user. */
export function staleCondition(stale: boolean, retainedBy?: string): Json {
  let message = "Branch exists in the git repository";
  if (stale) {
    message =
      retainedBy === undefined
        ? "Branch was not found in the git repository"
        : `Branch was not found in the git repository; retained because it is used by ${retainedBy}`;
  }
  return {
    type: "Stale",
    status: stale ? "True" : "False",
    reason: stale ? "BranchNotFoundInGit" : "BranchFoundInGit",
    message,
    lastTransitionTime: "2026-12-11T09:15:00Z",
    observedGeneration: 1,
  };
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
              ...(branch.staleMark?.label
                ? { "app.edp.epam.com/stale": "true" }
                : {}),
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
            ...(branch.staleMark?.condition === undefined
              ? {}
              : { conditions: [branch.staleMark.condition] }),
          },
        }),
  };
}

export interface GitServerFixture {
  name: string;
  namespace?: string;
  gitProvider?: string;
}

export function gitServerObject(gitServer: GitServerFixture): Json {
  return {
    apiVersion: "v2.edp.epam.com/v1",
    kind: "GitServer",
    metadata: {
      name: gitServer.name,
      namespace: gitServer.namespace ?? "edp",
      uid: `uid-${gitServer.name}`,
      creationTimestamp: "2026-12-10T09:00:00Z",
    },
    spec: {
      gitHost: "git.example.com",
      gitProvider: gitServer.gitProvider ?? "gitlab",
      gitUser: "git",
      httpsPort: 443,
      nameSshKeySecret: "gitlab-sshkey",
      sshPort: 22,
    },
  };
}

export interface ImageStreamTagFixture {
  name: string;
  created?: string;
  /** A tag that the operator wrote before it read digests has no `digest`. */
  digest?: string;
}

export interface CodebaseImageStreamFixture {
  name: string;
  project: string;
  namespace?: string;
  tags?: ImageStreamTagFixture[] | null;
  branchResource?: string;
}

export function codebaseImageStreamObject(
  stream: CodebaseImageStreamFixture
): Json {
  return {
    apiVersion: "v2.edp.epam.com/v1",
    kind: "CodebaseImageStream",
    metadata: {
      name: stream.name,
      namespace: stream.namespace ?? "edp",
      uid: `uid-${stream.name}`,
      creationTimestamp: "2026-12-10T09:15:00Z",
      ...(stream.branchResource === undefined
        ? {}
        : {
            labels: {
              "app.edp.epam.com/codebasebranch": stream.branchResource,
            },
          }),
    },
    spec: {
      codebase: stream.project,
      imageName: `registry.example.com/edp/${stream.project}`,
      ...(stream.tags === null
        ? {}
        : {
            tags: (stream.tags ?? []).map((tag) => ({
              name: tag.name,
              created: tag.created ?? "2026-12-10T09:20:00Z",
              ...(tag.digest === undefined ? {} : { digest: tag.digest }),
            })),
          }),
    },
  };
}

export interface ArgoApplicationFixture {
  deployment: string;
  environment: string;
  project: string;
  namespace?: string;
  resourceName?: string;
  tag?: string | null;
  targetRevision?: string;
  sources?: Json[] | null;
  health?: string | null;
  sync?: string | null;
  operationState?: Json | null;
  conditions?: unknown[];
  externalUrls?: string[];
  images?: string[];
  status?: Json | null;
}

export function argoApplicationObject(
  application: ArgoApplicationFixture
): Json {
  const name =
    application.resourceName ??
    `${getStageResourceName(application.deployment, application.environment)}-${application.project}`;
  const tag = application.tag === undefined ? "1.0.0" : application.tag;
  const source = {
    repoURL: "https://git.example.com/team/charts.git",
    path: `deploy-templates/${application.project}`,
    targetRevision: application.targetRevision ?? "main",
    helm: {
      parameters:
        tag === null
          ? []
          : [
              { name: "image.tag", value: tag },
              {
                name: "image.repository",
                value: `registry.example.com/edp/${application.project}`,
              },
            ],
    },
  };
  const operationState =
    application.operationState === undefined
      ? {
          phase: "Succeeded",
          message: "successfully synced (all tasks run)",
          startedAt: "2026-12-12T08:00:00Z",
          finishedAt: "2026-12-12T08:00:21Z",
        }
      : application.operationState;
  return {
    apiVersion: "argoproj.io/v1alpha1",
    kind: "Application",
    metadata: {
      name,
      namespace: application.namespace ?? "edp",
      uid: `uid-${name}`,
      creationTimestamp: "2026-12-11T09:35:00Z",
      labels: {
        "app.edp.epam.com/app-name": application.project,
        "app.edp.epam.com/pipeline": application.deployment,
        "app.edp.epam.com/stage": application.environment,
      },
    },
    spec: {
      destination: {
        namespace: `edp-${getStageResourceName(application.deployment, application.environment)}`,
        server: "https://kubernetes.default.svc",
      },
      project: "default",
      ...(application.sources === undefined
        ? { source }
        : application.sources === null
          ? { source, sources: null }
          : { sources: application.sources }),
    },
    ...(application.status === null
      ? {}
      : {
          status: application.status ?? {
            ...(application.health === null
              ? {}
              : { health: { status: application.health ?? "Healthy" } }),
            ...(application.sync === null
              ? {}
              : { sync: { status: application.sync ?? "Synced" } }),
            ...(operationState === null ? {} : { operationState }),
            ...(application.conditions === undefined
              ? {}
              : { conditions: application.conditions }),
            ...(application.externalUrls === undefined &&
            application.images === undefined
              ? {}
              : {
                  summary: {
                    ...(application.externalUrls === undefined
                      ? {}
                      : { externalURLs: application.externalUrls }),
                    ...(application.images === undefined
                      ? {}
                      : { images: application.images }),
                  },
                }),
          },
        }),
  };
}

export interface QuickLinkFixture {
  name: string;
  namespace?: string;
  /** A QuickLink that the platform owner has not configured has the URL `""`. */
  url?: string;
}

export function quickLinkObject(quickLink: QuickLinkFixture): Json {
  return {
    apiVersion: "v2.edp.epam.com/v1",
    kind: "QuickLink",
    metadata: {
      name: quickLink.name,
      namespace: quickLink.namespace ?? "edp",
      uid: `uid-${quickLink.name}`,
    },
    spec: {
      icon: "",
      type: "system",
      url: quickLink.url ?? "",
      visible: true,
    },
  };
}
