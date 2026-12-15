import { createDependencyTrackClient } from "../../../../clients/dependencyTrack/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { scaSummaryInputSchema, scaSummarySchema, type ScaSummary } from "../../../../schemas/sca.js";

const METRICS_DAYS = 90;

export const scaGetProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/projects/{project}/branches/{branch}/sca",
      protect: true,
      tags: ["sca"],
      summary: "Read the Dependency-Track project and the latest metrics of a Branch",
      description:
        "The route does not read Kubernetes: a Project or a Branch that does not exist gives the status `NONE`, as a Branch with no Dependency-Track project. " +
        "502: Dependency-Track answered with an error. 503: the integration is not configured, or Dependency-Track is unreachable. " +
        "504: Dependency-Track timed out.",
      errorResponses: [400, 401, 500, 502, 503, 504],
    },
  })
  .input(scaSummaryInputSchema)
  .output(scaSummarySchema)
  .query(async ({ input }): Promise<ScaSummary> => {
    const client = createDependencyTrackClient();
    const project = await client.getProjectByNameAndVersion(input.project, input.branch);
    if (!project) return { status: "NONE" };

    const series = await client.getProjectMetrics(project.uuid, METRICS_DAYS);
    return { status: "OK", project: { ...project }, metrics: series.at(-1) };
  });
