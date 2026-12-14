import { securityOverviewCodebasesInputSchema, securityOverviewCodebasesSchema } from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import { createDefectDojoClient, isDefectDojoConfigured } from "../../../../clients/defectDojo/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { withCountCache } from "../../securityOverview/cache.js";
import { readSecurityOverviewCodebases } from "../../securityOverview/codebases.js";
import { loadTenantFacts } from "../../securityOverview/tenantFacts.js";

export const CODEBASES_UNREADABLE =
  "The Codebases of this namespace cannot be listed with your access, so no project can be judged by its default branch.";

/**
 * The Code and Image part of the Security overview: every project of the tenant with the scans of its default branch.
 * The Codebases, their branches and image streams are read first, with the signed-in user's access: the Codebases and
 * their branches decide which branch is read, the image streams tell an own image apart. DefectDojo is read once per
 * `SECURITY_OVERVIEW_CACHE_TTL_MS` for the callers who read the same. A caller who may not list the Codebases gets an
 * error: no project could be judged, and an answer would read as "0 of N need attention".
 */
export const getSecurityOverviewCodebasesProcedure = protectedProcedure
  .input(securityOverviewCodebasesInputSchema)
  .output(securityOverviewCodebasesSchema)
  .query(async ({ input, ctx }) => {
    if (!isDefectDojoConfigured(process.env)) {
      return { state: "notConfigured" };
    }

    const facts = await loadTenantFacts(ctx.session, input.namespace);
    if (facts.defaultBranches === null) {
      throw new TRPCError({ code: "FORBIDDEN", message: CODEBASES_UNREADABLE });
    }
    return readSecurityOverviewCodebases(withCountCache(createDefectDojoClient()), facts, input);
  });
