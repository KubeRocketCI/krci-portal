import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { scaSummaryInputSchema, scaSummarySchema, type ScaSummary } from "../../../../schemas/sca.js";
import { findBranchProject, SCA_BRANCH_ROUTE_NOTE, SCA_UPSTREAM_ERRORS_NOTE } from "../../shared.js";

const METRICS_DAYS = 90;

export const scaGetProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/projects/{project}/branches/{branch}/sca",
      protect: true,
      tags: ["sca"],
      summary: "Read the Dependency-Track project and the latest metrics of a Branch",
      description: SCA_BRANCH_ROUTE_NOTE + SCA_UPSTREAM_ERRORS_NOTE,
      errorResponses: [400, 401, 500, 502, 503, 504],
    },
  })
  .input(scaSummaryInputSchema)
  .output(scaSummarySchema)
  .query(async ({ input }): Promise<ScaSummary> => {
    const { client, project } = await findBranchProject(input);
    if (!project) return { status: "NONE" };

    const series = await client.getProjectMetrics(project.uuid, METRICS_DAYS);
    return { status: "OK", project: { ...project }, metrics: series.at(-1) };
  });
