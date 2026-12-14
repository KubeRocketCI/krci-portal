import { codebaseFindingsInputSchema, codebaseFindingsSchema } from "@my-project/shared";
import { createDefectDojoClient, isDefectDojoConfigured } from "../../../../clients/defectDojo/index.js";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { composeCodebaseFindings } from "../../codebaseFindings/compose.js";
import { loadCodebaseFacts } from "../../codebaseFindings/facts.js";
import { withCountCache } from "../../securityOverview/cache.js";

/**
 * The "Security Findings" tab of a codebase: the Code and Image scans of its default branch with counts per scan, the
 * names of its other branches, and the containers that run in its Environments with their counts.
 * The branches, images, Environments and tags come from the Kubernetes objects the signed-in user can read, not from
 * the browser. A user who cannot read the codebase, its branches or its image streams gets the Kubernetes error; one
 * who may not list the Applications or the Stages gets no Environments.
 */
export const getCodebaseFindingsProcedure = protectedProcedure
  .input(codebaseFindingsInputSchema)
  .output(codebaseFindingsSchema)
  .query(async ({ input, ctx }) => {
    if (!isDefectDojoConfigured(process.env)) {
      return { state: "notConfigured" };
    }

    const facts = await loadCodebaseFacts(ctx.session, input);
    return composeCodebaseFindings(withCountCache(createDefectDojoClient()), facts);
  });
