import { type DecodedTaskRun, RECORD_TYPES, taskRunRecordsOutputSchema, z } from "@my-project/shared";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { listDecodedRecords } from "../../utils.js";
import { tektonInputSchemas } from "../../../../schemas/tektonInput.js";

/** All TaskRun records of a PipelineRun result. Feeds the task tree, diagram and steps of an archived run. */
export const getTaskRunRecordsProcedure = protectedProcedure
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
