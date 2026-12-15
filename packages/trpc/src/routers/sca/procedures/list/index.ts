import { createDependencyTrackClient } from "../../../../clients/dependencyTrack/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import {
  SCA_LIST_PAGE_SIZE_MAX,
  scaProjectListInputSchema,
  scaProjectListSchema,
  type ScaProjectList,
} from "../../../../schemas/sca.js";

export const scaListProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/sca/projects",
      protect: true,
      tags: ["sca"],
      summary: "List the Dependency-Track projects, paged by number",
      description:
        "An empty Dependency-Track portfolio gives `items: []` and `totalCount: 0`. " +
        "502: Dependency-Track answered with an error. 503: the integration is not configured, or Dependency-Track is unreachable. " +
        "504: Dependency-Track timed out.",
      errorResponses: [400, 401, 500, 502, 503, 504],
    },
  })
  .input(scaProjectListInputSchema)
  .output(scaProjectListSchema)
  .query(async ({ input }): Promise<ScaProjectList> => {
    const { projects, totalCount } = await createDependencyTrackClient().getProjects({
      pageNumber: input.pageNumber - 1,
      pageSize: Math.min(input.pageSize, SCA_LIST_PAGE_SIZE_MAX),
      searchTerm: input.searchTerm,
      onlyRoot: input.onlyRoot,
      excludeInactive: input.excludeInactive,
    });
    return { items: projects.map((project) => ({ ...project })), totalCount };
  });
