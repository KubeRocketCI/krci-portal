import { z } from "@my-project/shared";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { createDependencyTrackClient } from "../../../../clients/dependencyTrack/index.js";
import { TRPCError } from "@trpc/server";

/** Dependency-Track `/v1/project/lookup`. Throws NOT_FOUND when no project has this name and version. */
export const getProjectByNameAndVersion = protectedProcedure
  .input(
    z.object({
      projectName: z.string().describe("Name of the DependencyTrack project"),
      defaultBranch: z.string().describe("Default branch/version from Codebase spec"),
    })
  )
  .query(async ({ input }) => {
    const { projectName, defaultBranch } = input;
    const client = createDependencyTrackClient();

    try {
      const project = await client.getProjectByNameAndVersion(projectName, defaultBranch);

      if (project) {
        console.info(`[DependencyTrack] Found project: ${projectName} (version: ${defaultBranch})`);
        return project;
      }

      console.warn(`[DependencyTrack] Project not found: ${projectName} (version: ${defaultBranch})`);
      throw new TRPCError({
        code: "NOT_FOUND",
        message: `project ${projectName} (version: ${defaultBranch}) not found`,
      });
    } catch (error) {
      if (error instanceof TRPCError) {
        throw error;
      }
      console.error(`[DependencyTrack] Failed to lookup project: ${projectName}`, error);
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: error instanceof Error ? error.message : `Failed to lookup project: ${projectName}`,
        cause: error,
      });
    }
  });
