import { createDependencyTrackClient } from "../../clients/dependencyTrack/index.js";

/** The route does not read Kubernetes: a Project or a Branch that does not exist gives `NONE`. */
export const SCA_BRANCH_ROUTE_NOTE =
  "The route does not read Kubernetes: a Project or a Branch that does not exist gives the status `NONE`, as a Branch with no Dependency-Track project. ";

export const SCA_UPSTREAM_ERRORS_NOTE =
  "502: Dependency-Track answered with an error. 503: the integration is not configured, or Dependency-Track is unreachable. " +
  "504: Dependency-Track timed out.";

/** The Dependency-Track client and the project of a Branch; `project` is null when Dependency-Track has none. */
export async function findBranchProject(input: { project: string; branch: string }) {
  const client = createDependencyTrackClient();
  const project = await client.getProjectByNameAndVersion(input.project, input.branch);
  return { client, project };
}
