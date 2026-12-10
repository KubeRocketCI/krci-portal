import { exposedSecretsSummaryInputSchema, findingsSummarySchema } from "@my-project/shared";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { SECRET_LIST } from "../../platformFindings/list.js";
import { readPlatformSummary } from "../../platformFindings/procedure.js";

export const getExposedSecretsSummaryProcedure = protectedProcedure
  .input(exposedSecretsSummaryInputSchema)
  .output(findingsSummarySchema)
  .query(({ input: { newestOnly, ...scope }, ctx }) =>
    readPlatformSummary(ctx.session, scope, SECRET_LIST, { newestOnly })
  );
