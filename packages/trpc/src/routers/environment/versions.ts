import {
  codebaseImageStreamLabels,
  compareNames,
  findPreviousStage,
  getBranchProject,
  getLastTagName,
  getSourceStreamKind,
  getVerifiedImageStream,
  k8sCodebaseBranchConfig,
  k8sCodebaseImageStreamConfig,
  normalizeStreamNameSet,
  resolveInputImageStream,
  verifiedStreamName,
  type CDPipeline,
  type CodebaseBranch,
  type CodebaseImageStream,
  type Stage,
} from "@my-project/shared";
import { K8sClient } from "../../clients/k8s/index.js";
import type { EnvironmentProject } from "../../schemas/environment.js";
import { tektonInputSchemas } from "../../schemas/tektonInput.js";
import { mapWithConcurrency } from "../../utils/mapWithConcurrency/index.js";
import { withAccess } from "../pipelineRun/apiErrors.js";
import { getResourceOrUndefined } from "../pipelineRun/lookup.js";
import { READ_CONCURRENCY } from "./read.js";

type ProjectVersions = Pick<EnvironmentProject, "versionSource" | "latestVersion" | "stableVersion">;

export interface EnvironmentScope {
  cdPipeline: CDPipeline;
  environment: Stage;
  environments: Stage[];
}

const isKubernetesName = (name: string): boolean => tektonInputSchemas.k8sSubdomainName.safeParse(name).success;

const branchLabelOf = (stream: CodebaseImageStream | undefined): string | undefined =>
  stream?.metadata.labels?.[codebaseImageStreamLabels.codebaseBranch];

async function readByName<T>(
  resource: "Versions" | "Branches",
  namespace: string,
  names: readonly string[],
  read: (name: string) => Promise<T>
): Promise<(T | undefined)[]> {
  return withAccess(resource, "get", namespace, () =>
    mapWithConcurrency(names, READ_CONCURRENCY, (name) => getResourceOrUndefined(() => read(name)))
  );
}

export interface ProjectStreams {
  versions: ProjectVersions;
  sourceStream: CodebaseImageStream | undefined;
  /** Undefined for a Project that takes the previous Environment, unless `inputStreams`. */
  inputStream: CodebaseImageStream | undefined;
}

export async function readProjectVersions(
  k8sClient: Pick<K8sClient, "getResource">,
  namespace: string,
  scope: EnvironmentScope,
  projects: readonly string[]
): Promise<Map<string, ProjectVersions>> {
  const streams = await readProjectStreams(k8sClient, namespace, scope, projects);
  return new Map([...streams].map(([project, { versions }]) => [project, versions]));
}

export async function readProjectStreams(
  k8sClient: Pick<K8sClient, "getResource">,
  namespace: string,
  { cdPipeline, environment, environments }: EnvironmentScope,
  projects: readonly string[],
  { inputStreams = false }: { inputStreams?: boolean } = {}
): Promise<Map<string, ProjectStreams>> {
  const deployment = cdPipeline.metadata.name;
  const { order, name: environmentName } = environment.spec;
  const previous = findPreviousStage(environments, order, deployment);
  const promoted = new Set(cdPipeline.spec.applicationsToPromote ?? []);
  const inputDockerStreamsSet = normalizeStreamNameSet(cdPipeline.spec.inputDockerStreams ?? []);
  const fromPrevious = (project: string) => getSourceStreamKind(promoted.has(project), order) === "previous";

  const names = new Set<string>();
  for (const project of projects) {
    names.add(verifiedStreamName(deployment, environmentName, project));
    if (!fromPrevious(project) || inputStreams) inputDockerStreamsSet.forEach((name) => names.add(name));
    if (fromPrevious(project) && previous) names.add(verifiedStreamName(deployment, previous.spec.name, project));
  }
  const streamNames = [...names].filter(isKubernetesName).sort(compareNames);
  const streams = (
    await readByName(
      "Versions",
      namespace,
      streamNames,
      (name) => k8sClient.getResource(k8sCodebaseImageStreamConfig, name, namespace) as Promise<CodebaseImageStream>
    )
  ).filter((stream): stream is CodebaseImageStream => stream !== undefined);

  const sourceOf = (project: string, isPromote: boolean) =>
    resolveInputImageStream({
      imageStreams: streams.filter((stream) => stream.spec.codebase === project),
      stageOrder: order,
      inputDockerStreamsSet,
      stages: environments,
      cdPipelineName: deployment,
      isPromote,
    });
  const sources = new Map(projects.map((project) => [project, sourceOf(project, promoted.has(project))]));

  const branchNames = [
    ...new Set(
      projects.flatMap((project) => {
        const branch = fromPrevious(project) ? undefined : branchLabelOf(sources.get(project));
        return branch && isKubernetesName(branch) ? [branch] : [];
      })
    ),
  ];
  const branches = new Map<string, CodebaseBranch>();
  const found = await readByName(
    "Branches",
    namespace,
    branchNames,
    (name) => k8sClient.getResource(k8sCodebaseBranchConfig, name, namespace) as Promise<CodebaseBranch>
  );
  branchNames.forEach((name, index) => {
    if (found[index]) branches.set(name, found[index]);
  });

  return new Map(
    projects.map((project) => {
      const source = sources.get(project);
      const branch = branches.get(branchLabelOf(source) ?? "");
      const gitBranch = branch && getBranchProject(branch) === project ? branch.spec?.branchName : undefined;
      let versionSource: ProjectVersions["versionSource"] = null;
      if (fromPrevious(project)) versionSource = previous ? { environment: previous.spec.name } : null;
      else if (gitBranch) versionSource = { branch: gitBranch };

      return [
        project,
        {
          versions: {
            versionSource,
            latestVersion: getLastTagName(source) ?? null,
            stableVersion:
              getLastTagName(getVerifiedImageStream(streams, deployment, environmentName, project)) ?? null,
          },
          sourceStream: source,
          inputStream: sourceOf(project, false),
        },
      ];
    })
  );
}
