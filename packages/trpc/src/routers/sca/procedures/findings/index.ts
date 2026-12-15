import { createDependencyTrackClient } from "../../../../clients/dependencyTrack/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { scaFindingsInputSchema, scaFindingsSchema, type ScaFindings } from "../../../../schemas/sca.js";
import { SCA_FINDINGS_MAX, sortFindings, truncateFindings } from "../../../../utils/sca/index.js";

export const scaFindingsProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/projects/{project}/branches/{branch}/sca/findings",
      protect: true,
      tags: ["sca"],
      summary: "List the Dependency-Track findings of a Branch",
      description:
        "Dependency-Track does not page its findings: the Portal returns at most " +
        `${SCA_FINDINGS_MAX} and sets \`truncated\` when more matched. ` +
        "The route does not read Kubernetes: a Project or a Branch that does not exist gives the status `NONE`, as a Branch with no Dependency-Track project. " +
        "Suppressed findings are left out unless `suppressed` is true. " +
        "502: Dependency-Track answered with an error. 503: the integration is not configured, or Dependency-Track is unreachable. " +
        "504: Dependency-Track timed out.",
      errorResponses: [400, 401, 500, 502, 503, 504],
    },
  })
  .input(scaFindingsInputSchema)
  .output(scaFindingsSchema)
  .query(async ({ input }): Promise<ScaFindings> => {
    const client = createDependencyTrackClient();
    const project = await client.getProjectByNameAndVersion(input.project, input.branch);
    if (!project) return { status: "NONE", items: [], truncated: false };

    const all = await client.getFindingsByProject(project.uuid, {
      suppressed: input.suppressed,
      source: input.source,
    });
    const severities = input.severity;
    const matching = severities ? all.filter((finding) => severities.has(finding.vulnerability.severity)) : all;

    return { status: "OK", ...truncateFindings(sortFindings(matching)) };
  });
