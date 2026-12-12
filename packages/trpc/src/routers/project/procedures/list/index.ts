import { k8sCodebaseConfig, type Codebase } from "@my-project/shared";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { projectListInputSchema, projectListSchema, type ProjectList } from "../../../../schemas/project.js";
import { collectionPager, type CollectionOrder } from "../../../../utils/collection/index.js";
import { getInitializedK8sClient } from "../../../k8s/utils/getInitializedK8sClient/index.js";
import { toPublicApiError, withAccess } from "../../../pipelineRun/apiErrors.js";
import { defaultNamespace } from "../../../pipelineRun/defaultNamespace.js";
import { listCompleteOrThrow } from "../../../pipelineRun/lookup.js";
import { toProjectObject } from "../../object.js";

const PROJECTS: CollectionOrder<Codebase> = { collection: "projects" };

export const projectListProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/projects",
      protect: true,
      tags: ["project"],
      summary: "List the Projects of a namespace, sorted by name",
      errorResponses: [400, 401, 403, 500],
    },
  })
  .input(projectListInputSchema)
  .output(projectListSchema)
  .query(async ({ input, ctx }): Promise<ProjectList> => {
    try {
      const { limit, cursor, type } = input;
      const namespace = input.namespace ?? defaultNamespace();
      const search = input.search?.toLowerCase();
      const pager = collectionPager(PROJECTS, { limit, cursor }, { namespace, type, search });

      const k8sClient = getInitializedK8sClient(ctx);
      const codebases = await withAccess("Projects", "list", namespace, () =>
        listCompleteOrThrow<Codebase>(k8sClient, k8sCodebaseConfig, namespace, "")
      );
      const { rows, nextCursor } = pager.pageOf(
        codebases.filter(
          ({ metadata, spec }) =>
            (type === undefined || spec.type === type) &&
            (search === undefined || metadata.name.toLowerCase().includes(search))
        )
      );
      return { items: rows.map((codebase) => toProjectObject(codebase, ctx.portalUrl)), nextCursor };
    } catch (error) {
      throw toPublicApiError(error, ctx, "Project list refused");
    }
  });
