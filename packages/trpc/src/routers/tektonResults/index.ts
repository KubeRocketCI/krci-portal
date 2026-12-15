import { t } from "../../trpc.js";
import {
  listTektonResultsProcedure,
  listTektonRecordsProcedure,
  getTektonResultPipelineRunProcedure,
  getSummaryProcedure,
  getTaskListProcedure,
  getTaskRunLogsProcedure,
  getTaskRunRecordsProcedure,
  getCustomRunRecordsProcedure,
  getPipelineRunResultsProcedure,
} from "./procedures/index.js";

export const tektonResultsRouter = t.router({
  listResults: listTektonResultsProcedure,
  listRecords: listTektonRecordsProcedure,
  getPipelineRun: getTektonResultPipelineRunProcedure,
  getTaskList: getTaskListProcedure,
  getTaskRunLogs: getTaskRunLogsProcedure,
  getTaskRunRecords: getTaskRunRecordsProcedure,
  getCustomRunRecords: getCustomRunRecordsProcedure,
  getPipelineRunResults: getPipelineRunResultsProcedure,
  getSummary: getSummaryProcedure,
});
