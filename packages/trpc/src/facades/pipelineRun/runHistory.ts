import {
  buildAnnotationClause,
  buildTaskRunLogFilter,
  decodeTektonRecordData,
  fetchRepositoryTask,
  isSafeCELStringContent,
  normalizeHistoryPipelineRun,
  normalizeHistoryTaskRun,
  normalizeResultToPipelineRun,
  parseRecordName,
  RECORD_TYPES,
  taskRunLabels,
  tektonResultAnnotations,
  toCELStringLiteral,
  type DecodedLogRecord,
  type DecodedPipelineRun,
  type DecodedTaskRun,
  type PipelineRun,
  type TaskRun,
  type TektonResult,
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
import { historyTimeUs, isoOfUs } from "./runTime.js";

/** Tekton Results rejects a page size below 5. */
export const MIN_RUN_HISTORY_PAGE_SIZE = 5;
const RECORD_PAGE_SIZE = 100;
const MAX_RECORD_PAGES = 10;

/** Names in one filter: the filter stays below `CEL_FILTER_MAX_LENGTH` with names of 253 characters. */
export const NAMES_PER_FILTER = 12;

/**
 * What the run history holds for the log of one TaskRun.
 * `empty`: a Log record of zero bytes with no store error. The watcher sends no content for a log of
 * zero bytes, so Tekton Results keeps `isStored` false on it; `GetLog` answers 404.
 * `notStored`: each Log record failed to store or has no content to read; the read route also gives it for a
 * log read fault.
 * `noRecord`: no Log record; the watcher writes one when the TaskRun ends.
 */
export type LogPresence = "stored" | "empty" | "notStored" | "noRecord";

export type ReadLog = (taskRunName: string, onChunk: (text: string) => void) => Promise<LogPresence>;

export interface ArchivedRun {
  run: PipelineRun;
  taskRuns: TaskRun[];
  readLog: ReadLog;
}

type GitSource = Pick<ArchivedRun, "run" | "taskRuns">;

export type RunHistoryClientOf = (namespace: string, options: { timeoutMs?: number }) => TektonResultsClient;

export interface RunHistoryOptions {
  /** Time limit of each request. Default: the 30 s of the Tekton Results client. */
  timeoutMs?: number;
  logFault: (error: unknown, message: string) => void;
  /** A factory that throws the not configured error gives no run history. */
  clientOf?: RunHistoryClientOf;
}

/** A place in the order of Tekton Results: `create_time` desc, then uid desc. */
export interface RunHistoryPlace {
  timeUs: number;
  uid: string;
}

/** CEL clause: a Result after `place` in the order of Tekton Results. */
export function afterPlaceClause({ timeUs, uid }: RunHistoryPlace): string {
  const time = `timestamp(${toCELStringLiteral(isoOfUs(timeUs))})`;
  return `(create_time < ${time} || (create_time == ${time} && uid < ${toCELStringLiteral(uid)}))`;
}

export interface RunHistoryPage {
  /** Newest Result `create_time` first, in the live shape (`normalizeResultToPipelineRun`). */
  runs: PipelineRun[];
  nextPageToken: string | undefined;
  /** The last Result of the page, also a Result with no run name; `undefined` for an empty page. */
  last: RunHistoryPlace | undefined;
}

/** A Result with no `object.metadata.name` gets its uid as name and cannot merge with its live run. */
const hasRunName = (result: TektonResult): boolean => {
  const name = result.annotations?.[tektonResultAnnotations.objectMetadataName];
  return typeof name === "string" && name !== "";
};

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
  static open(
    namespace: string,
    { timeoutMs, logFault, clientOf = createTektonResultsClient }: RunHistoryOptions
  ): RunHistory | undefined {
    try {
      return new RunHistory(clientOf(namespace, { timeoutMs }), namespace, logFault);
    } catch (error) {
      if (findHttpError(error) instanceof HttpNotConfiguredError) return undefined;
      throw error;
    }
  }

  /** Drops the Results with no run name. */
  async listRuns({
    filter,
    pageSize,
    pageToken,
  }: {
    filter: string;
    pageSize: number;
    pageToken?: string;
  }): Promise<RunHistoryPage> {
    const response = await this.call(() =>
      this.client.listResults({ filter, pageSize, pageToken, orderBy: "create_time desc" })
    );
    const results = response?.results ?? [];
    const oldest = results.at(-1);
    return {
      runs: results.filter(hasRunName).map((result) => normalizeResultToPipelineRun(result, this.namespace)),
      nextPageToken: response?.next_page_token || undefined,
      last: oldest && {
        timeUs: historyTimeUs(normalizeResultToPipelineRun(oldest, this.namespace)),
        uid: oldest.uid,
      },
    };
  }

  /**
   * A name can have several Results: the TaskRun records count only in the Result of the newest PipelineRun record.
   * A name that is not CEL-safe has no source.
   */
  async readGitSources(
    names: readonly string[],
    withCommit: ReadonlySet<string>
  ): Promise<{ sources: Map<string, GitSource>; faults: unknown[] }> {
    const safe = names.filter(isSafeCELStringContent);
    const groups: string[][] = [];
    for (let start = 0; start < safe.length; start += NAMES_PER_FILTER) {
      groups.push(safe.slice(start, start + NAMES_PER_FILTER));
    }
    const settled = await Promise.allSettled(groups.map((group) => this.readGitGroup(group, withCommit)));
    const sources = new Map<string, GitSource>();
    const faults: unknown[] = [];
    for (const outcome of settled) {
      if (outcome.status === "rejected") {
        faults.push(outcome.reason);
        continue;
      }
      for (const [name, source] of outcome.value) sources.set(name, source);
    }
    return { sources, faults };
  }

  private async readGitGroup(group: string[], withCommit: ReadonlySet<string>): Promise<Map<string, GitSource>> {
    const cloned = group.filter((name) => withCommit.has(name));
    const [runRecords, taskRunRecords] = await Promise.all([
      this.listAll(
        "-",
        "create_time asc",
        `data_type == ${toCELStringLiteral(RECORD_TYPES.PIPELINE_RUN)} && ` +
          `(${group.map((name) => `data.metadata.name == ${toCELStringLiteral(name)}`).join(" || ")})`
      ),
      cloned.length === 0
        ? []
        : this.listAll(
            "-",
            "create_time asc",
            `data_type == ${toCELStringLiteral(RECORD_TYPES.TASK_RUN)} && ` +
              `data.metadata.labels[${toCELStringLiteral(taskRunLabels.pipelineTask)}] == ${toCELStringLiteral(fetchRepositoryTask.name)} && ` +
              `(${cloned.map(parentRunClause).join(" || ")})`
          ),
    ]);

    const newest = new Map<string, { record: TektonResultRecord; data: DecodedPipelineRun }>();
    for (const found of decodeAll<DecodedPipelineRun>(runRecords, RECORD_TYPES.PIPELINE_RUN)) {
      const name = found.data.metadata?.name;
      const current = name === undefined ? undefined : newest.get(name);
      if (
        name !== undefined &&
        group.includes(name) &&
        (!current || creationTimeOf(found.data) >= creationTimeOf(current.data))
      ) {
        newest.set(name, found);
      }
    }
    const sources = new Map<string, GitSource & { resultName: string | undefined }>();
    for (const [name, { record, data }] of newest) {
      sources.set(name, {
        run: normalizeHistoryPipelineRun(data),
        taskRuns: [],
        resultName: parseRecordName(record.name)?.resultUid,
      });
    }
    for (const { record, data } of decodeAll<DecodedTaskRun>(taskRunRecords, RECORD_TYPES.TASK_RUN)) {
      const source = sources.get(data.metadata?.labels?.[taskRunLabels.parentPipelineRun] ?? "");
      if (source && source.resultName === parseRecordName(record.name)?.resultUid) {
        source.taskRuns.push(asTaskRun(data));
      }
    }
    return sources;
  }

  /** On a duplicate name, the run with the newest creation time. */
  async findByName(name: string): Promise<ArchivedRun | undefined> {
    const newest = await this.newestRecord(name);
    return newest && this.archivedRun(newest.record, newest.data);
  }

  async findManifestByName(name: string): Promise<PipelineRun | undefined> {
    const newest = await this.newestRecord(name);
    return newest ? normalizeHistoryPipelineRun(newest.data) : undefined;
  }

  async has(name: string): Promise<boolean> {
    return (await this.newestRecord(name)) !== undefined;
  }

  private async newestRecord(name: string) {
    const { records } = await this.call(() =>
      this.client.listRecords("-", {
        filter: `data_type == ${toCELStringLiteral(RECORD_TYPES.PIPELINE_RUN)} && data.metadata.name == ${toCELStringLiteral(name)}`,
        pageSize: MIN_RUN_HISTORY_PAGE_SIZE,
        orderBy: "create_time desc",
      })
    );
    return decodeAll<DecodedPipelineRun>(records ?? [], RECORD_TYPES.PIPELINE_RUN)
      .filter(({ data }) => data.metadata?.name === name)
      .sort((a, b) => creationTimeOf(b.data) - creationTimeOf(a.data))[0];
  }

  /**
   * The names of `runs` with a Result before their own place in the order of Tekton Results: a newer copy.
   * Each filter bounds each name by its own place, so each Result of an answer is a newer copy; a later filter
   * asks only for the names that stay open.
   */
  async namesWithNewerCopy(runs: ({ name: string } & RunHistoryPlace)[]): Promise<Set<string>> {
    const found = new Set<string>();
    for (let start = 0; start < runs.length; start += NAMES_PER_FILTER) {
      let open = runs.slice(start, start + NAMES_PER_FILTER);
      while (open.length > 0) {
        const clauses = open.map(({ name, timeUs, uid }) => {
          const time = `timestamp(${toCELStringLiteral(isoOfUs(timeUs))})`;
          return (
            `(${buildAnnotationClause(tektonResultAnnotations.objectMetadataName, name)} && ` +
            `(create_time > ${time} || (create_time == ${time} && uid > ${toCELStringLiteral(uid)})))`
          );
        });
        const filter = `summary.type == ${toCELStringLiteral(RECORD_TYPES.PIPELINE_RUN)} && (${clauses.join(" || ")})`;
        const { runs: newer, nextPageToken } = await this.listRuns({ filter, pageSize: RECORD_PAGE_SIZE });
        for (const run of newer) found.add(run.metadata.name);
        if (!nextPageToken) break;
        open = open.filter(({ name }) => !found.has(name));
      }
    }
    return found;
  }

  /**
   * The record that the watcher names in the annotation `results.tekton.dev/record` of a live run.
   * Ids that are not UUIDs, or a record of another run (`uid`), give `undefined`.
   */
  async findByRecordName(recordName: string, uid: string | undefined): Promise<ArchivedRun | undefined> {
    const record = await this.recordByName(recordName, uid);
    return record && this.archivedRun(record.record, record.data);
  }

  async findManifestByRecordName(recordName: string, uid: string | undefined): Promise<PipelineRun | undefined> {
    const record = await this.recordByName(recordName, uid);
    return record && normalizeHistoryPipelineRun(record.data);
  }

  private async recordByName(recordName: string, uid: string | undefined) {
    const ids = parseRecordName(recordName);
    if (!ids || !isUuid(ids.resultUid) || !isUuid(ids.recordUid)) return undefined;
    const record = await this.callOrNotFound(() => this.client.getRecord(ids.resultUid, ids.recordUid));
    if (!record) return undefined;
    const [decoded] = decodeAll<DecodedPipelineRun>([record], RECORD_TYPES.PIPELINE_RUN);
    if (!decoded || (uid !== undefined && decoded.data.metadata?.uid !== uid)) return undefined;
    return decoded;
  }

  private async archivedRun(record: TektonResultRecord, data: DecodedPipelineRun): Promise<ArchivedRun> {
    const ids = parseRecordName(record.name);
    const resultUid = ids?.resultUid ?? "-";
    const name = data.metadata.name;
    const records = await this.listAll(
      resultUid,
      "create_time asc",
      `data_type == ${toCELStringLiteral(RECORD_TYPES.TASK_RUN)} && ${parentRunClause(name)}`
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
  private async readLog(resultUid: string, taskRunName: string, onChunk: (text: string) => void): Promise<LogPresence> {
    const records = await this.listAll(resultUid, "create_time asc", buildTaskRunLogFilter(taskRunName));
    const logs = decodeAll<LogRecordData>(records, RECORD_TYPES.LOG).filter(
      ({ data }) => data.spec?.resource?.name === taskRunName
    );
    if (logs.length === 0) return "noRecord";
    const stored = logs
      .filter(({ data }) => data.status?.isStored && data.status.size !== 0)
      .map(({ record }) => parseRecordName(record.name))
      .filter((ids) => ids !== null);
    const empty = logs.some(({ data }) => !data.status?.size && !data.status?.errorOnStoreMsg);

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
    if (found) return "stored";
    return empty ? "empty" : "notStored";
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

function parentRunClause(name: string): string {
  return `data.metadata.labels[${toCELStringLiteral(taskRunLabels.parentPipelineRun)}] == ${toCELStringLiteral(name)}`;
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
