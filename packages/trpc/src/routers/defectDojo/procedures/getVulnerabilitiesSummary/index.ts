import { findingsSummarySchema, vulnerabilitiesSummaryInputSchema } from "@my-project/shared";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { VULNERABILITY_LIST } from "../../platformFindings/list.js";
import { readPlatformSummary } from "../../platformFindings/procedure.js";

export const getVulnerabilitiesSummaryProcedure = protectedProcedure
  .input(vulnerabilitiesSummaryInputSchema)
  .output(findingsSummarySchema)
  .query(({ input, ctx }) => readPlatformSummary(ctx.session, input, VULNERABILITY_LIST));
