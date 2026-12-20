import {
  compareNames,
  createDeployPipelineRunDraft,
  k8sTriggerTemplateConfig,
  type ApplicationPayload,
  type CDPipeline,
  type CodebaseImageStream,
  type PipelineRun,
  type Stage,
  type TriggerTemplate,
} from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import { K8sClient } from "../../clients/k8s/index.js";
import { tektonInputSchemas } from "../../schemas/tektonInput.js";
import { validationCause } from "../../utils/restErrorReason/index.js";
import { readDeploymentEnvironments } from "../deployment/read.js";
import { readDeployedState } from "../environment/deployedState.js";
import { readApplications } from "../environment/projects.js";
import { findEnvironment } from "../environment/read.js";
import { readProjectStreams, type ProjectStreams } from "../environment/versions.js";
import { withAccess } from "./apiErrors.js";
import { getResourceOrUndefined } from "./lookup.js";

export interface DeployVersion {
  project: string;
  version: string;
  customValues?: boolean;
}

export interface ResolveDeployDraftInput {
  namespace: string;
  deployment: string;
  environment: string;
  versions: readonly DeployVersion[];
}

export interface ResolvedDeployDraft {
  draft: PipelineRun;
  renamed: () => PipelineRun;
  cdPipeline: CDPipeline;
  stage: Stage;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

async function readDeployTemplate(
  k8sClient: Pick<K8sClient, "getResource">,
  namespace: string,
  cdPipeline: CDPipeline,
  stage: Stage
): Promise<PipelineRun> {
  const name = stage.spec.triggerTemplate;
  const notFound = (triggerTemplate?: string) =>
    new TRPCError({
      code: "CONFLICT",
      message: `deploy TriggerTemplate of stage '${stage.metadata.name}' does not exist`,
      cause: validationCause("deploy_template_not_found", {
        deployment: cdPipeline.metadata.name,
        environment: stage.spec.name,
        namespace,
        ...(triggerTemplate === undefined ? {} : { triggerTemplate }),
      }),
    });

  // The Stage author sets the name: untrusted input to the request path.
  if (!tektonInputSchemas.k8sSubdomainName.safeParse(name).success) throw notFound();

  const triggerTemplate = await withAccess("TriggerTemplates", "get", namespace, () =>
    getResourceOrUndefined(
      () => k8sClient.getResource(k8sTriggerTemplateConfig, name, namespace) as Promise<TriggerTemplate>
    )
  );
  if (!triggerTemplate) throw notFound(name);

  const resourceTemplate: unknown = triggerTemplate.spec?.resourcetemplates?.[0];
  if (!isObject(resourceTemplate) || !isObject(resourceTemplate.metadata) || !isObject(resourceTemplate.spec)) {
    throw new TRPCError({
      code: "CONFLICT",
      message: `deploy TriggerTemplate '${name}' carries no resourcetemplate with metadata and spec`,
      cause: validationCause("deploy_template_misconfigured", { triggerTemplate: name }),
    });
  }
  // The schema models only `spec.pipelineRef.name` on a resourcetemplate; the runtime payload is a full PipelineRun.
  return resourceTemplate as unknown as PipelineRun;
}

function assertOneVersionForEachProject(cdPipeline: CDPipeline, versions: readonly DeployVersion[]): string[] {
  const deployment = cdPipeline.metadata.name;
  const projects = [...new Set(cdPipeline.spec.applications ?? [])].sort(compareNames);
  const requested = new Set(versions.map(({ project }) => project));

  const outside = [...requested].filter((project) => !projects.includes(project)).sort(compareNames);
  if (outside.length > 0) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `projects ${outside.join(", ")} are not in cdpipeline '${deployment}'`,
      cause: validationCause("project_not_in_deployment", { deployment, projects: outside }),
    });
  }

  const missing = projects.filter((project) => !requested.has(project));
  if (missing.length > 0) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `no version for projects ${missing.join(", ")} of cdpipeline '${deployment}'`,
      cause: validationCause("project_version_missing", { deployment, projects: missing }),
    });
  }
  return projects;
}

const tagOf = (stream: CodebaseImageStream | undefined, version: string) =>
  stream?.spec.tags?.find((tag) => tag.name === version);

function assertVersionInSource(project: string, version: string, { versions, sourceStream }: ProjectStreams): void {
  if (tagOf(sourceStream, version)) return;

  const source = versions.versionSource;
  throw new TRPCError({
    code: "BAD_REQUEST",
    message: `version '${version}' is not a tag of the source stream of project '${project}'`,
    cause: validationCause("version_not_found", {
      project,
      version,
      ...(source?.branch === undefined ? {} : { sourceBranch: source.branch }),
      ...(source?.environment === undefined ? {} : { sourceEnvironment: source.environment }),
    }),
  });
}

/** The step order is the error order of `pipelineRun.deploy`. */
export async function resolveDeployDraft(
  k8sClient: Pick<K8sClient, "getResource" | "listResource">,
  { namespace, deployment, environment, versions }: ResolveDeployDraftInput
): Promise<ResolvedDeployDraft> {
  const { cdPipeline, environments } = await readDeploymentEnvironments(k8sClient, namespace, deployment);
  const stage = findEnvironment(environments, deployment, environment);
  const pipelineRunTemplate = await readDeployTemplate(k8sClient, namespace, cdPipeline, stage);
  const projects = assertOneVersionForEachProject(cdPipeline, versions);

  const streams = await readProjectStreams(
    k8sClient,
    namespace,
    { cdPipeline, environment: stage, environments },
    projects,
    { inputStreams: true }
  );
  const requested = new Map(versions.map((item) => [item.project, item]));
  for (const project of projects) {
    assertVersionInSource(project, requested.get(project)!.version, streams.get(project)!);
  }

  const applications = versions.some(({ customValues }) => customValues === undefined)
    ? await readApplications(k8sClient, namespace, cdPipeline.metadata.name, stage.spec.name)
    : new Map();

  const appPayload: Record<string, ApplicationPayload> = {};
  for (const project of projects) {
    const { version, customValues } = requested.get(project)!;
    const { sourceStream, inputStream } = streams.get(project)!;
    const imageDigest = tagOf(sourceStream, version)?.digest || tagOf(inputStream, version)?.digest;
    appPayload[project] = {
      imageTag: version,
      customValues: customValues ?? readDeployedState(applications.get(project)).customValues,
      ...(imageDigest ? { imageDigest } : {}),
    };
  }

  const build = () => {
    const draft = createDeployPipelineRunDraft({ cdPipeline, stage, pipelineRunTemplate, appPayload });
    draft.metadata.namespace = namespace;
    return draft;
  };
  return { draft: build(), renamed: build, cdPipeline, stage };
}
