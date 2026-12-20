import {
  fetchRepositoryTask,
  getPipelineRunAnnotation,
  pipelineRunLabels,
  pipelineRunResultName,
  pipelineType,
  taskRunLabels,
  tektonResultAnnotations,
  type PipelineRun,
  type TaskRun,
} from "@my-project/shared";

const FULL_COMMIT_SHA = /^[0-9a-f]{40}$/;

export interface GitFacts {
  readonly gitTag: string | null;
  readonly fetchedCommit: string | null;
}

const NO_GIT_FACTS: GitFacts = { gitTag: null, fetchedCommit: null };

export function isBuildRun(run: PipelineRun): boolean {
  return run.metadata.labels?.[pipelineRunLabels.pipelineType] === pipelineType.build;
}

function fullShaOf(value: unknown): string | null {
  const sha = typeof value === "string" ? value.toLowerCase() : undefined;
  return sha !== undefined && FULL_COMMIT_SHA.test(sha) ? sha : null;
}

function resultOf(results: readonly { name: string; value?: unknown }[] | undefined, name: string): unknown {
  return results?.find((result) => result.name === name)?.value;
}

/** `taskRuns` must be only TaskRuns that `run` owns: no owner check here. */
export function gitFactsOf(run: PipelineRun, taskRuns: readonly TaskRun[]): GitFacts {
  if (!isBuildRun(run)) return NO_GIT_FACTS;
  const tag = resultOf(run.status?.results, pipelineRunResultName.vcsTag);
  const fetchRepository = taskRuns.find(
    (taskRun) => taskRun.metadata.labels?.[taskRunLabels.pipelineTask] === fetchRepositoryTask.name
  );
  return {
    gitTag: typeof tag === "string" && tag.trim() !== "" ? tag.trim() : null,
    fetchedCommit: fullShaOf(resultOf(fetchRepository?.status?.results, fetchRepositoryTask.commitResult)),
  };
}

export function annotationCommitOf(run: PipelineRun): string | null {
  return fullShaOf(getPipelineRunAnnotation(run, tektonResultAnnotations.gitCommitSha));
}

export function needsFetchedCommit(run: PipelineRun): boolean {
  return isBuildRun(run) && annotationCommitOf(run) === null;
}

export function commitShaOf(run: PipelineRun, { fetchedCommit }: GitFacts): string | null {
  return annotationCommitOf(run) ?? fetchedCommit;
}
