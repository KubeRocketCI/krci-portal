import {
  buildTaskRunLogFilter,
  decodeTektonRecordData,
  normalizeHistoryPipelineRun,
  normalizeHistoryTaskRun,
  parseRecordName,
  RECORD_TYPES,
  taskRunLabels,
  toCELStringLiteral,
  type DecodedLogRecord,
  type DecodedPipelineRun,
  type DecodedTaskRun,
  type PipelineRun,
  type TaskRun,
  type TektonResultRecord,
} from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import {
  findHttpError,
  HttpCancelledError,
  HttpNotConfiguredError,
  HttpStatusError,
} from "../../clients/http/index.js";
import { createTektonResultsClient, type TektonResultsClient } from "../../clients/tektonResults/index.js";
import { tektonInputSchemas } from "../../schemas/tektonInput.js";
import { publicCause } from "../../utils/restErrorReason/index.js";

/** Tekton Results rejects a page size below 5. */
const RUN_LOOKUP_PAGE_SIZE = 5;
const RECORD_PAGE_SIZE = 100;
const MAX_RECORD_PAGES = 10;

/** Gives the stored log of one TaskRun to `onChunk` in pieces; false when the run history stores none. */
export type ReadLog = (taskRunName: string, onChunk: (text: string) => void) => Promise<boolean>;

export interface ArchivedRun {
  run: PipelineRun;
  taskRuns: TaskRun[];
  readLog: ReadLog;
}

export interface RunHistoryOptions {
  /** Time limit of each request. Default: the 30 s of the Tekton Results client. */
  timeoutMs?: number;
  logFault: (error: unknown, message: string) => void;
}

type LogRecordData = DecodedLogRecord & { spec?: { resource?: { name?: string } } };

/**
 * The run history of one namespace, read with the Portal ServiceAccount token.
 * Each fault of Tekton Results gives `archive_unreachable`; a 404 of one record or one log is "not stored".
 */
export class RunHistory {
  private constructor(
    private readonly client: TektonResultsClient,
    private readonly namespace: string,
    private readonly logFault: RunHistoryOptions["logFault"]
  ) {}

  /** `undefined`: `TEKTON_RESULTS_URL` is not set. */
  static open(namespace: string, { timeoutMs, logFault }: RunHistoryOptions): RunHistory | undefined {
    try {
      return new RunHistory(createTektonResultsClient(namespace, { timeoutMs }), namespace, logFault);
    } catch (error) {
      if (findHttpError(error) instanceof HttpNotConfiguredError) return undefined;
      throw error;
    }
  }

  /** On a duplicate name, the run with the newest creation time. */
  async findByName(name: string): Promise<ArchivedRun | undefined> {
    const newest = await this.newestRecord(name);
    return newest && this.archivedRun(newest.record, newest.data);
  }

  async has(name: string): Promise<boolean> {
    return (await this.newestRecord(name)) !== undefined;
  }

  private async newestRecord(name: string) {
    const { records } = await this.call(() =>
      this.client.listRecords("-", {
        filter: `data_type == ${toCELStringLiteral(RECORD_TYPES.PIPELINE_RUN)} && data.metadata.name == ${toCELStringLiteral(name)}`,
        pageSize: RUN_LOOKUP_PAGE_SIZE,
        orderBy: "create_time desc",
      })
    );
    return decodeAll<DecodedPipelineRun>(records ?? [], RECORD_TYPES.PIPELINE_RUN)
      .filter(({ data }) => data.metadata?.name === name)
      .sort((a, b) => creationTimeOf(b.data) - creationTimeOf(a.data))[0];
  }

  /**
   * The record that the watcher names in the annotation `results.tekton.dev/record` of a live run.
   * Ids that are not UUIDs, or a record of another run (`uid`), give `undefined`.
   */
  async findByRecordName(recordName: string, uid: string | undefined): Promise<ArchivedRun | undefined> {
    const ids = parseRecordName(recordName);
    if (!ids || !isUuid(ids.resultUid) || !isUuid(ids.recordUid)) return undefined;
    const record = await this.callOrNotFound(() => this.client.getRecord(ids.resultUid, ids.recordUid));
    if (!record) return undefined;
    const [decoded] = decodeAll<DecodedPipelineRun>([record], RECORD_TYPES.PIPELINE_RUN);
    if (!decoded || (uid !== undefined && decoded.data.metadata?.uid !== uid)) return undefined;
    return this.archivedRun(decoded.record, decoded.data);
  }

  private async archivedRun(record: TektonResultRecord, data: DecodedPipelineRun): Promise<ArchivedRun> {
    const ids = parseRecordName(record.name);
    const resultUid = ids?.resultUid ?? "-";
    const name = data.metadata.name;
    const records = await this.listAll(
      resultUid,
      "create_time asc",
      `data_type == ${toCELStringLiteral(RECORD_TYPES.TASK_RUN)} && ` +
        `data.metadata.labels[${toCELStringLiteral(taskRunLabels.parentPipelineRun)}] == ${toCELStringLiteral(name)}`
    );
    const taskRuns = decodeAll<DecodedTaskRun>(records, RECORD_TYPES.TASK_RUN)
      .filter(({ data: taskRun }) => taskRun.metadata?.labels?.[taskRunLabels.parentPipelineRun] === name)
      .map(({ data: taskRun }) => asTaskRun(taskRun));

    return {
      run: normalizeHistoryPipelineRun(data),
      taskRuns,
      readLog: (taskRunName, onChunk) => this.readLog(resultUid, taskRunName, onChunk),
    };
  }

  /** Log records in creation order, each read as a stream; a part that does not end its last line gets a line feed. */
  private async readLog(resultUid: string, taskRunName: string, onChunk: (text: string) => void): Promise<boolean> {
    const records = await this.listAll(resultUid, "create_time asc", buildTaskRunLogFilter(taskRunName));
    const stored = decodeAll<LogRecordData>(records, RECORD_TYPES.LOG)
      .filter(
        ({ data }) => data.spec?.resource?.name === taskRunName && data.status?.isStored && data.status.size !== 0
      )
      .map(({ record }) => parseRecordName(record.name))
      .filter((ids) => ids !== null);

    let found = false;
    for (const ids of stored) {
      let last = "";
      const read = await this.callOrNotFound(async () => {
        await this.client.readLogContent(ids.resultUid, ids.recordUid, (text) => {
          last = text.at(-1) ?? last;
          onChunk(text);
        });
        return true;
      });
      if (!read) continue;
      found = true;
      if (last !== "" && last !== "\n") onChunk("\n");
    }
    return found;
  }

  private async listAll(resultUid: string, orderBy: string, filter: string): Promise<TektonResultRecord[]> {
    const records: TektonResultRecord[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < MAX_RECORD_PAGES; page++) {
      const response = await this.call(() =>
        this.client.listRecords(resultUid, {
          filter,
          pageSize: RECORD_PAGE_SIZE,
          pageToken,
          orderBy,
        })
      );
      records.push(...(response.records ?? []));
      pageToken = response.next_page_token || undefined;
      if (!pageToken) return records;
    }
    this.logFault(
      undefined,
      `run history of namespace '${this.namespace}': more than ${MAX_RECORD_PAGES * RECORD_PAGE_SIZE} records ` +
        `in result ${resultUid}; the rest is not read`
    );
    return records;
  }

  private async callOrNotFound<T>(request: () => Promise<T>): Promise<T | undefined> {
    try {
      return await request();
    } catch (error) {
      const http = findHttpError(error);
      if (http instanceof HttpStatusError && http.status === 404) return undefined;
      throw this.unreachable(error);
    }
  }

  private async call<T>(request: () => Promise<T>): Promise<T> {
    try {
      return await request();
    } catch (error) {
      throw this.unreachable(error);
    }
  }

  private unreachable(error: unknown): unknown {
    const http = findHttpError(error);
    if (!http || http instanceof HttpCancelledError) return error;
    this.logFault(error, `run history of namespace '${this.namespace}' unreachable`);
    return new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: `run history of namespace '${this.namespace}' unreachable: ${http.message}`,
      cause: publicCause("tekton-results", "archive_unreachable"),
    });
  }
}

function isUuid(value: string): boolean {
  return tektonInputSchemas.uuid.safeParse(value).success;
}

function decodeAll<T>(records: TektonResultRecord[], type: string): { record: TektonResultRecord; data: T }[] {
  return records.flatMap((record) => {
    if (record.data?.type !== type) return [];
    try {
      return [{ record, data: decodeTektonRecordData<T>(record.data.value) }];
    } catch {
      return [];
    }
  });
}

function creationTimeOf(run: DecodedPipelineRun): number {
  return Date.parse(run.metadata?.creationTimestamp ?? "") || 0;
}

/** `normalizeHistoryTaskRun` drops `retriesStatus`. */
function asTaskRun(decoded: DecodedTaskRun): TaskRun {
  const taskRun = normalizeHistoryTaskRun(decoded);
  const retriesStatus = (decoded.status as { retriesStatus?: unknown } | undefined)?.retriesStatus;
  return taskRun.status && retriesStatus !== undefined
    ? { ...taskRun, status: { ...taskRun.status, retriesStatus } }
    : taskRun;
}
