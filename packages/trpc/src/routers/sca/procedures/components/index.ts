import { protectedProcedure } from "../../../../procedures/protected/index.js";
import {
  SCA_LIST_PAGE_SIZE_MAX,
  scaComponentsInputSchema,
  scaComponentsSchema,
  type ScaComponents,
} from "../../../../schemas/sca.js";
import { componentMatchesSeverity, fetchAllComponents, paginate } from "../../../../utils/sca/index.js";
import { findBranchProject, SCA_BRANCH_ROUTE_NOTE, SCA_UPSTREAM_ERRORS_NOTE } from "../../shared.js";

export const scaComponentsProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/projects/{project}/branches/{branch}/sca/components",
      protect: true,
      tags: ["sca"],
      summary: "List the Dependency-Track components of a Branch, paged by number",
      description:
        SCA_BRANCH_ROUTE_NOTE +
        "`onlyOutdated` and `onlyDirect` are filters of Dependency-Track. " +
        SCA_UPSTREAM_ERRORS_NOTE,
      errorResponses: [400, 401, 500, 502, 503, 504],
    },
  })
  .input(scaComponentsInputSchema)
  .output(scaComponentsSchema)
  .query(async ({ input, signal, ctx }): Promise<ScaComponents> => {
    const { client, project } = await findBranchProject(input);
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
      { signal }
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
