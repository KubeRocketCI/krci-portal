import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { scaFindingsInputSchema, scaFindingsSchema, type ScaFindings } from "../../../../schemas/sca.js";
import { SCA_FINDINGS_MAX, sortFindings, truncateFindings } from "../../../../utils/sca/index.js";
import { findBranchProject, SCA_BRANCH_ROUTE_NOTE, SCA_UPSTREAM_ERRORS_NOTE } from "../../shared.js";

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
        SCA_BRANCH_ROUTE_NOTE +
        "Suppressed findings are left out unless `suppressed` is true. " +
        SCA_UPSTREAM_ERRORS_NOTE,
      errorResponses: [400, 401, 500, 502, 503, 504],
    },
  })
  .input(scaFindingsInputSchema)
  .output(scaFindingsSchema)
  .query(async ({ input }): Promise<ScaFindings> => {
    const { client, project } = await findBranchProject(input);
    if (!project) return { status: "NONE", items: [], truncated: false };

    const all = await client.getFindingsByProject(project.uuid, {
      suppressed: input.suppressed,
      source: input.source,
    });
    const severities = input.severity;
    const matching = severities ? all.filter((finding) => severities.has(finding.vulnerability.severity)) : all;

    return { status: "OK", ...truncateFindings(sortFindings(matching)) };
  });
