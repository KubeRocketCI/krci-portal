import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { z } from "@my-project/shared";
import { createGitFusionClient } from "../../../../clients/gitfusion/index.js";

export const getOrganizationListProcedure = protectedProcedure
  .input(
    z.object({
      // Note: clusterName and namespace are accepted for API compatibility
      // but not used - GitFusion uses network policies for cluster-level security
      clusterName: z.string(),
      namespace: z.string(),
      gitServer: z.string(),
    })
  )
  .query(async ({ input }) => {
    const { gitServer } = input;

    const gitFusionClient = createGitFusionClient();
    return gitFusionClient.getOrganizations(gitServer);
  });
