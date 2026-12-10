import { z } from "zod";
import { type DecodedTaskRun, RECORD_TYPES, taskRunRecordsOutputSchema } from "@my-project/shared";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { listDecodedRecords } from "../../utils.js";
import { tektonInputSchemas } from "../../../../schemas/tektonInput.js";

/** All TaskRun records of a PipelineRun result. Feeds the task tree, diagram and steps of an archived run. */
export const getTaskRunRecordsProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/pipeline-runs/{resultUid}/task-runs",
      protect: true,
      tags: ["tekton-results"],
      deprecated: true,
      summary: "Deprecated: use GET /v1/pipelineruns/{name}",
      description:
        "Deprecated: `GET /v1/pipelineruns/{name}` reads a PipelineRun with its Tasks and Steps. It takes the " +
        "PipelineRun name, which `GET /v1/pipelineruns` gives.",
    },
  })
  .input(
    z.object({
      namespace: tektonInputSchemas.namespace,
      resultUid: tektonInputSchemas.uuid,
    })
  )
  .output(taskRunRecordsOutputSchema)
  .query(async ({ input }) => ({
    taskRuns: await listDecodedRecords<DecodedTaskRun>(
      input.namespace,
      input.resultUid,
      RECORD_TYPES.TASK_RUN,
      "TaskRun"
    ),
  }));
