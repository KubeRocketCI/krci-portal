import {
  applicationLabels,
  compareNames,
  k8sApplicationConfig,
  k8sCodebaseConfig,
  k8sCodebaseImageStreamConfig,
  k8sStageConfig,
  type CodebaseFindingsInput,
} from "@my-project/shared";
import type { CustomSession } from "../../../context/types.js";
import { createLabelSelectorString } from "../../k8s/utils/createLabelSelectorString/index.js";
import { rethrowOrHandleK8sError } from "../../k8s/utils/handleK8sError/index.js";
import { listProjectBranches } from "../../pipelineRun/lookup.js";
import {
  applicationSchema,
  codebaseBranchSchema,
  codebaseImageStreamSchema,
  codebaseSchema,
  compareStages,
  listIfReadable,
  parseAll,
  readAsUser,
  stageKey,
  stageSchema,
  type Application,
  type FindingsKubeReader,
  type Stage,
} from "../kube.js";
import { sortedUnique } from "../platformFindings/facts.js";

/** A Stage that an Argo CD Application deploys the codebase to. */
export interface CodebaseEnvironment {
  /** `spec.cdPipeline` of the Stage, the Application label `app.edp.epam.com/pipeline`. */
  cdPipeline: string;
  /** `spec.name` of the Stage, the Application label `app.edp.epam.com/stage`. */
  stage: string;
  /** `spec.clusterName` of the Stage. The Stage and the Application are read from the portal cluster whatever it is. */
  clusterName: string;
  /** `spec.namespace` of the Stage. */
  namespace: string;
  /** `metadata.name` of the Application: the value of the test tag `app`. */
  applicationName: string;
}

/** The Kubernetes values a codebase's findings are joined to DefectDojo by. */
export interface CodebaseFacts {
  name: string;
  namespace: string;
  /** `spec.defaultBranch` of the Codebase, as written, when a CodebaseBranch has it. `null`: none has it. */
  defaultBranch: string | null;
  /** `spec.branchName` of every CodebaseBranch: the default branch first, the others by name. */
  branches: string[];
  /** `spec.imageName` of every CodebaseImageStream of the codebase. */
  ownImageNames: string[];
  environments: CodebaseEnvironment[];
}

/**
 * The branch a project is judged by: `spec.defaultBranch` of its Codebase when a CodebaseBranch has that name, as
 * written. `branchNames` `null`: the caller may not list the CodebaseBranches, so the Codebase is taken at its word.
 */
export function confirmedDefaultBranch(defaultBranch: string, branchNames: readonly string[] | null): string | null {
  return branchNames === null || branchNames.includes(defaultBranch) ? defaultBranch : null;
}

/** Branch names with the default branch first, if it is one of them, then the others by name. */
export function orderBranches(names: Iterable<string>, defaultBranch: string | null): string[] {
  const others = new Set(names);
  const hasDefaultBranch = defaultBranch !== null && others.delete(defaultBranch);
  return [...(hasDefaultBranch ? [defaultBranch] : []), ...sortedUnique(others)];
}

/**
 * The branches of the codebase other than its default branch, in the order of `branches`; all of them when
 * `defaultBranch` is `null`.
 */
export function otherBranchesOf({
  branches,
  defaultBranch,
}: Pick<CodebaseFacts, "branches" | "defaultBranch">): string[] {
  return branches.filter((branch) => branch !== defaultBranch);
}

/**
 * The Applications that name a Stage by their `pipeline` and `stage` labels. Of two Applications of one Stage the
 * first by name counts. An Application without a Stage and a Stage without an Application are no Environments.
 */
function joinEnvironments(applications: Application[], stages: Stage[]): CodebaseEnvironment[] {
  const stagesByKey = new Map<string, Stage>();
  for (const stage of [...stages].sort(compareStages)) {
    const key = stageKey(stage.spec.cdPipeline, stage.spec.name);
    if (!stagesByKey.has(key)) stagesByKey.set(key, stage);
  }
  const byName = [...applications].sort((a, b) => compareNames(a.metadata.name, b.metadata.name));

  const joined = new Map<string, { environment: CodebaseEnvironment; stage: Stage }>();
  for (const { metadata } of byName) {
    const cdPipeline = metadata.labels?.[applicationLabels.pipeline];
    const stageName = metadata.labels?.[applicationLabels.stage];
    if (!cdPipeline || !stageName) {
      continue;
    }

    const key = stageKey(cdPipeline, stageName);
    const stage = stagesByKey.get(key);
    if (stage && !joined.has(key)) {
      const { clusterName, namespace } = stage.spec;
      joined.set(key, {
        environment: { cdPipeline, stage: stageName, clusterName, namespace, applicationName: metadata.name },
        stage,
      });
    }
  }

  return [...joined.values()].sort((a, b) => compareStages(a.stage, b.stage)).map(({ environment }) => environment);
}

export type CodebaseBranchFacts = Omit<CodebaseFacts, "environments">;

async function readBranchFacts(
  reader: FindingsKubeReader,
  { namespace, name }: CodebaseFindingsInput
): Promise<CodebaseBranchFacts> {
  const [codebase, branches, imageStreams] = await Promise.all([
    reader.getResource(k8sCodebaseConfig, name, namespace),
    listProjectBranches(reader, namespace, name),
    reader.listResource(k8sCodebaseImageStreamConfig, namespace),
  ]);

  const { defaultBranch } = codebaseSchema.parse(codebase).spec;
  const branchNames = parseAll(codebaseBranchSchema, branches).map((branch) => branch.spec.branchName);

  return {
    name,
    namespace,
    defaultBranch: confirmedDefaultBranch(defaultBranch, branchNames),
    branches: orderBranches(branchNames, defaultBranch),
    ownImageNames: parseAll(codebaseImageStreamSchema, imageStreams.items)
      .filter((imageStream) => imageStream.spec.codebase === name)
      .map((imageStream) => imageStream.spec.imageName),
  };
}

export async function readCodebaseFacts(
  reader: FindingsKubeReader,
  input: CodebaseFindingsInput
): Promise<CodebaseFacts> {
  try {
    const [facts, applications, stages] = await Promise.all([
      readBranchFacts(reader, input),
      listIfReadable(
        reader,
        k8sApplicationConfig,
        input.namespace,
        createLabelSelectorString({ [applicationLabels.appName]: input.name })
      ),
      listIfReadable(reader, k8sStageConfig, input.namespace),
    ]);

    return {
      ...facts,
      environments: joinEnvironments(
        parseAll(applicationSchema, applications.items),
        parseAll(stageSchema, stages.items)
      ),
    };
  } catch (error) {
    return rethrowOrHandleK8sError(error);
  }
}

/**
 * Reads the codebase with the signed-in user's access: a user who cannot read it, its branches or its image streams
 * gets the Kubernetes error.
 */
export function loadCodebaseFacts(session: CustomSession, input: CodebaseFindingsInput): Promise<CodebaseFacts> {
  return readAsUser(session, (reader) => readCodebaseFacts(reader, input));
}

export function loadCodebaseBranchFacts(
  session: CustomSession,
  input: CodebaseFindingsInput
): Promise<CodebaseBranchFacts> {
  return readAsUser(session, (reader) => readBranchFacts(reader, input));
}
