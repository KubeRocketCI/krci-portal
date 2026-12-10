import { z } from "zod";
import {
  decodeTektonRecordData,
  buildTaskRunLogFilter,
  parseRecordName,
  DecodedPipelineRun,
  DecodedLogRecord,
} from "@my-project/shared";
import { protectedProcedure } from "../../../../procedures/protected/index.js";
import { createTektonResultsClient } from "../../../../clients/tektonResults/index.js";
import { tektonInputSchemas } from "../../../../schemas/tektonInput.js";
import type { FastifyRequest } from "fastify";

// ANSI escape codes for terminal styling (supported by xterm.js)
// Using 256-color palette with darker colors for better contrast on white backgrounds
// All colors are from the same intensity level for visual harmony
const ANSI = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  // Primary blue - darker shade visible on white background
  primary: "\x1b[38;5;26m", // Dodger Blue 2
  // Destructive red - darker shade for errors
  destructive: "\x1b[38;5;160m", // Red 3
  // Amber/orange for info messages - darker shade
  amber: "\x1b[38;5;172m", // Orange 3
  // Muted gray for secondary text
  muted: "\x1b[38;5;238m", // Grey 27
  // Border gray for separators
  border: "\x1b[38;5;236m", // Grey 19
};

// Helper to create styled task headers
function formatTaskHeader(taskName: string, taskRunName: string, hasLogs: boolean): string {
  const icon = hasLogs ? "▶" : "○";
  const headerLine = `${ANSI.primary}${ANSI.bold}${icon} Task: ${taskName}${ANSI.reset}`;
  const subLine = `${ANSI.muted}  └─ TaskRun: ${taskRunName}${ANSI.reset}`;
  return `\n${headerLine}\n${subLine}\n`;
}

function formatTaskSeparator(): string {
  return `${ANSI.border}${ANSI.dim}${"─".repeat(60)}${ANSI.reset}\n`;
}

function formatErrorMessage(message: string): string {
  return `${ANSI.destructive}  ✗ ${message}${ANSI.reset}\n`;
}

function formatInfoMessage(message: string): string {
  return `${ANSI.amber}  ℹ ${message}${ANSI.reset}\n`;
}

/**
 * Helper to format log content lines with task name prefix
 */
function formatLogContent(taskName: string, logContent: string): string[] {
  const parts: string[] = [];
  const lines = logContent.split("\n");

  for (const line of lines) {
    if (line.trim()) {
      parts.push(`[${taskName}]  ${line}\n`);
    } else {
      parts.push("\n");
    }
  }

  return parts;
}

/**
 * Helper to process logs for a single TaskRun
 * Fetches and formats all log records for the given TaskRun
 */
async function processTaskRunLogs(
  client: ReturnType<typeof createTektonResultsClient>,
  taskName: string,
  taskRunName: string,
  resultUid: string,
  log: FastifyRequest["log"] | undefined
): Promise<string[]> {
  const parts: string[] = [];

  // List log records for this TaskRun
  const logsResponse = await client.listRecords(resultUid, {
    filter: buildTaskRunLogFilter(taskRunName),
    pageSize: 10,
  });

  if (logsResponse.records.length === 0) {
    parts.push(formatTaskHeader(taskName, taskRunName, false));
    parts.push(formatInfoMessage("No logs available"));
    return parts;
  }

  for (const logRecord of logsResponse.records) {
    const decoded = decodeTektonRecordData<DecodedLogRecord>(logRecord.data.value);
    const status = decoded.status || {};

    if (!status.isStored || status.size === 0) {
      if (status.errorOnStoreMsg) {
        log?.error({ errorOnStoreMsg: status.errorOnStoreMsg, taskRunName }, "TaskRun log was not stored");
      }
      parts.push(formatTaskHeader(taskName, taskRunName, false));
      parts.push(formatInfoMessage("Log content not stored"));
      continue;
    }

    const parsed = parseRecordName(logRecord.name);
    if (!parsed) continue;

    const logContent = await client.getLogContent(parsed.resultUid, parsed.recordUid);

    parts.push(formatTaskHeader(taskName, taskRunName, true));
    parts.push(formatTaskSeparator());
    parts.push(...formatLogContent(taskName, logContent));
  }

  return parts;
}

/**
 * Get formatted logs for a PipelineRun from Tekton Results
 * Returns all TaskRun logs with [task-name] prefixes for easy reading
 */
export const getPipelineRunLogsProcedure = protectedProcedure
  .meta({
    openapi: {
      method: "GET",
      path: "/v1/pipeline-runs/{resultUid}/logs",
      protect: true,
      tags: ["tekton-results"],
      deprecated: true,
      summary: "Deprecated: use GET /v1/pipelineruns/{name}/logs",
      description:
        "Deprecated: `GET /v1/pipelineruns/{name}/logs` reads the log of a Task or a Step. No route returns the " +
        "log of the whole PipelineRun: `GET /v1/pipelineruns/{name}` gives its Task names, read the log of each " +
        "Task. The new routes take the PipelineRun name, which `GET /v1/pipelineruns` gives.",
    },
  })
  .input(
    z.object({
      namespace: tektonInputSchemas.namespace,
      resultUid: tektonInputSchemas.uuid,
      recordUid: tektonInputSchemas.uuid,
    })
  )
  .output(z.object({ logs: z.string() }))
  .query(async ({ input, ctx }) => {
    const { namespace, resultUid, recordUid } = input;
    const client = createTektonResultsClient(namespace);

    // Get PipelineRun record to extract TaskRuns
    const pipelineRunRecord = await client.getRecord(resultUid, recordUid);
    const pipelineRun = decodeTektonRecordData<DecodedPipelineRun>(pipelineRunRecord.data.value);

    const childRefs = pipelineRun.status?.childReferences || [];
    const logParts: string[] = [];

    // Fetch logs for all TaskRuns in parallel; allSettled preserves order and isolates failures
    const results = await Promise.allSettled(
      childRefs.map((childRef) =>
        processTaskRunLogs(client, childRef.pipelineTaskName, childRef.name, resultUid, ctx.req?.log)
      )
    );

    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      const childRef = childRefs[i];
      if (result.status === "fulfilled") {
        logParts.push(...result.value);
      } else {
        ctx.req?.log?.error({ err: result.reason, taskRunName: childRef.name }, "TaskRun log read failed");
        logParts.push(formatTaskHeader(childRef.pipelineTaskName, childRef.name, false));
        logParts.push(formatErrorMessage("The logs of this TaskRun are not available."));
      }
    }

    return {
      logs: logParts.join("") || "No logs available for this PipelineRun",
    };
  });
