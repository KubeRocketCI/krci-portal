import { createDependencyTrackClient } from "../../../../clients/dependencyTrack/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import {
  SCA_LIST_PAGE_SIZE_MAX,
  scaComponentsInputSchema,
  scaComponentsSchema,
  type ScaComponents,
} from "../../../../schemas/sca.js";
import {
  componentMatchesSeverity,
  fetchAllComponents,
  paginate,
  SCA_UPSTREAM_MAX_PAGES,
  SCA_UPSTREAM_PAGE_SIZE,
} from "../../../../utils/sca/index.js";

export const scaComponentsProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/projects/{project}/branches/{branch}/sca/components",
      protect: true,
      tags: ["sca"],
      summary: "List the Dependency-Track components of a Branch, paged by number",
      description:
        "The route does not read Kubernetes: a Project or a Branch that does not exist gives the status `NONE`, as a Branch with no Dependency-Track project. " +
        "`onlyOutdated` and `onlyDirect` are filters of Dependency-Track. " +
        "502: Dependency-Track answered with an error. 503: the integration is not configured, or Dependency-Track is unreachable. " +
        "504: Dependency-Track timed out.",
      errorResponses: [400, 401, 500, 502, 503, 504],
    },
  })
  .input(scaComponentsInputSchema)
  .output(scaComponentsSchema)
  .query(async ({ input, signal, ctx }): Promise<ScaComponents> => {
    const client = createDependencyTrackClient();
    const project = await client.getProjectByNameAndVersion(input.project, input.branch);
    if (!project) return { status: "NONE", items: [], totalCount: 0, truncated: false };

    const filters = { onlyOutdated: input.onlyOutdated, onlyDirect: input.onlyDirect };
    const pageSize = Math.min(input.pageSize, SCA_LIST_PAGE_SIZE_MAX);
    const severities = input.severity;

    if (severities === undefined) {
      const page = await client.getComponents(
        project.uuid,
        { pageNumber: input.pageNumber - 1, pageSize, ...filters },
        signal
      );
      return { status: "OK", items: page.components, totalCount: page.totalCount, truncated: false };
    }

    const { items: all, truncated } = await fetchAllComponents(
      (pageNumber, upstreamPageSize) =>
        client.getComponents(project.uuid, { pageNumber, pageSize: upstreamPageSize, ...filters }, signal),
      { maxPages: SCA_UPSTREAM_MAX_PAGES, upstreamPageSize: SCA_UPSTREAM_PAGE_SIZE, signal }
    );
    if (truncated) {
      ctx.req?.log?.warn(
        { project: input.project, branch: input.branch, uuid: project.uuid, collected: all.length },
        "sca components severity filter hit the page cap, results are truncated"
      );
    }
    const page = paginate(
      all.filter((component) => componentMatchesSeverity(component, severities)),
      input.pageNumber,
      pageSize
    );
    return { status: "OK", items: page.items, totalCount: page.totalCount, truncated };
  });
