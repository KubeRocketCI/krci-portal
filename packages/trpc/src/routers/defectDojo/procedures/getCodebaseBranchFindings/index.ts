import { codebaseBranchFindingsInputSchema, codebaseBranchFindingsSchema } from "@my-project/shared";
import { createDefectDojoClient, isDefectDojoConfigured } from "../../../../clients/defectDojo/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { composeCodebaseBranchFindings } from "../../codebaseFindings/branches.js";
import { loadCodebaseBranchFacts } from "../../codebaseFindings/facts.js";
import { withCountCache } from "../../securityOverview/cache.js";

/**
 * The "Security Findings" tab of a codebase, its other branches: one page of them with their Code or Image scans,
 * asked when the reader opens them. The branches come from the CodebaseBranches the signed-in user can read, as for
 * `getCodebaseFindings`.
 */
export const getCodebaseBranchFindingsProcedure = protectedProcedure
  .input(codebaseBranchFindingsInputSchema)
  .output(codebaseBranchFindingsSchema)
  .query(async ({ input, ctx }) => {
    if (!isDefectDojoConfigured(process.env)) {
      return { state: "notConfigured" };
    }

    const { level, page, ...codebase } = input;
    const facts = await loadCodebaseBranchFacts(ctx.session, codebase);
    return composeCodebaseBranchFindings(withCountCache(createDefectDojoClient()), facts, { level, page });
  });
