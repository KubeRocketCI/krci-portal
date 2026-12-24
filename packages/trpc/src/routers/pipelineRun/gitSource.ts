import {
  getGitSourceProject,
  GIT_SOURCE_PROJECT_PARAM,
  GIT_SOURCE_URL_PARAM,
  needsGitServerSecret,
  resolveGitServerCloneSource,
  withGitServerSource,
  type GitSourceFault,
  type PipelineRunDraft,
} from "@my-project/shared";
import { K8sClient } from "../../clients/k8s/index.js";
import { invalidInputError } from "../../utils/restErrorReason/index.js";
import { getCodebase, getProjectGitServer } from "./lookup.js";

const PROJECT_FIELD = `params.${GIT_SOURCE_PROJECT_PARAM}`;

const FAULTS: Record<GitSourceFault, { field: string; rule: string }> = {
  no_secret: { field: PROJECT_FIELD, rule: "names a Project whose Git server has no secret" },
  url_conflict: {
    field: `params.${GIT_SOURCE_URL_PARAM}`,
    rule: "must be an HTTPS URL: the Git server of the Project uses HTTPS",
  },
};

export async function withProjectGitSource(
  k8sClient: Pick<K8sClient, "getResource">,
  namespace: string,
  draft: PipelineRunDraft
): Promise<PipelineRunDraft> {
  if (!needsGitServerSecret(draft)) {
    return draft;
  }

  const project = getGitSourceProject(draft);

  if (!project) {
    throw invalidInputError(
      PROJECT_FIELD,
      "is required: it names the Project whose Git server gives the Git secret",
      `the TriggerTemplate leaves the Git secret name unset and the request has no ${GIT_SOURCE_PROJECT_PARAM}`
    );
  }

  const codebase = await getCodebase(k8sClient, namespace, project);
  const gitServer = await getProjectGitServer(k8sClient, namespace, codebase);
  const bound = withGitServerSource(draft, resolveGitServerCloneSource(gitServer, codebase.spec.gitUrlPath));

  if (bound.fault) {
    const { field, rule } = FAULTS[bound.fault];

    throw invalidInputError(
      field,
      rule,
      `${bound.fault}: git server '${gitServer.metadata.name}' of codebase '${project}'`
    );
  }

  return bound.run;
}
