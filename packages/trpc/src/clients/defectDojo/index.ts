import { stripTrailingSlash } from "@my-project/shared";
import { TRPCError } from "@trpc/server";
import { ZodError, type ZodType, type ZodTypeAny } from "zod";
import { TtlCache } from "../../utils/ttlCache/index.js";
import { createHttpService, HttpError, HttpStatusError, type HttpService } from "../http/index.js";
import { loadDefectDojoConfig } from "./config.js";
import {
  DEFAULT_PRODUCT_TYPE,
  DEFECTDOJO_SERVICE_NAME,
  DEFECTDOJO_TIMEOUT_MS,
  FINDINGS_MAX_PAGE_SIZE,
  ID_CACHE_MAX_ENTRIES,
  ID_CACHE_TTL_MS,
  LIST_PAGE_SIZE,
  NEWEST_OPEN_TEST_MAX_PAGES,
  levelOfScanType,
  type DefectDojoFindingStateFilter,
} from "./constants.js";
import {
  countsRequest,
  findingsRequest,
  productsByTagTextRequest,
  productsRequest,
  productTypeRequest,
  testRequest,
  testsRequest,
  testTypeRequest,
  toOptionalTagFilter,
  toTagFilter,
  type DefectDojoRequest,
  type FindingsRequestScope,
  type ListPage,
} from "./requests.js";
import {
  countsAnswerSchema,
  findingsPageSchema,
  listPageSchema,
  namedRowsPageSchema,
  productRowSchema,
  productTypeRefSchema,
  testEngagementSchema,
  testRowSchema,
  testSchema,
  type FindingRow,
  type TestEngagement,
  type TestRow,
} from "./schemas.js";
import type {
  DefectDojoClientConfig,
  DefectDojoFinding,
  DefectDojoFindingTest,
  DefectDojoFindingsPage,
  DefectDojoFindingsQuery,
  DefectDojoFindingsScope,
  DefectDojoNewestOpenTest,
  DefectDojoProduct,
  DefectDojoResult,
  DefectDojoScope,
  DefectDojoSeverityCounts,
  DefectDojoTest,
  DefectDojoTestsFilter,
} from "./types.js";

export * from "./constants.js";
export * from "./count.js";
export * from "./outage.js";
export * from "./types.js";
export { isDefectDojoConfigured } from "./config.js";
export { toTagCase } from "./requests.js";

/**
 * Ids by DefectDojo address and name: test types by scan type, Product Types by name. One lookup serves every client
 * until it expires. A name without an object is not kept: a scan of it may be imported, the type created, any time.
 */
const testTypeIdCache = new TtlCache<number>({ ttlMs: ID_CACHE_TTL_MS, maxEntries: ID_CACHE_MAX_ENTRIES });
const productTypeIdCache = new TtlCache<number>({ ttlMs: ID_CACHE_TTL_MS, maxEntries: ID_CACHE_MAX_ENTRIES });

class NamedRowNotFound extends Error {}

/** @internal Forgets the cached ids, for tests. */
export function resetIdCaches(): void {
  testTypeIdCache.clear();
  productTypeIdCache.clear();
}

/** A request that `fetch` refused to build. Carries no text: the message of the refusal quotes the settings. */
class InvalidRequest extends Error {
  constructor() {
    super("the request cannot be built from the settings");
  }
}

/**
 * Creates the client of the environment. Without `DEFECTDOJO_URL` or `DEFECTDOJO_TOKEN` the client answers every
 * call with `notConfigured`.
 */
export function createDefectDojoClient(env: NodeJS.ProcessEnv = process.env): DefectDojoClient {
  return new DefectDojoClient(loadDefectDojoConfig(env) ?? { apiBaseURL: "", token: "" });
}

/**
 * Read-only client of DefectDojo: API v2 for lists and filters, API v3 for severity counts.
 * Sends GET requests only, with the token of the portal's user.
 *
 * Every call answers with a `DefectDojoResult`: `notConfigured`, `unreachable`, `noScanData` or `data`.
 */
export class DefectDojoClient {
  private readonly http: HttpService | null;
  private readonly apiBaseURL: string;
  private readonly webBaseURL: string;
  private readonly productType: string;
  private readonly listPageSize: number;

  constructor(config: DefectDojoClientConfig) {
    const apiBaseURL = stripTrailingSlash(config.apiBaseURL);

    this.apiBaseURL = apiBaseURL;
    this.http =
      apiBaseURL && config.token
        ? createHttpService({
            name: DEFECTDOJO_SERVICE_NAME,
            baseURL: apiBaseURL,
            timeoutMs: config.timeoutMs ?? DEFECTDOJO_TIMEOUT_MS,
            headers: { Authorization: `Token ${config.token}` },
          })
        : null;
    this.webBaseURL = stripTrailingSlash(config.webBaseURL) || apiBaseURL;
    this.productType = config.productType || DEFAULT_PRODUCT_TYPE;
    this.listPageSize = config.listPageSize ?? LIST_PAGE_SIZE;
  }

  /** The DefectDojo and the Product Type this client reads: what a cache of its answers is keyed by. */
  get cacheScope(): string {
    return `${this.apiBaseURL}\n${this.productType}`;
  }

  /** Products that carry every one of `tags`, of the configured Product Type. Tags are lower-cased. */
  listProducts(tags: readonly string[]): Promise<DefectDojoResult<DefectDojoProduct[]>> {
    return this.run<DefectDojoProduct[]>(async (http) => {
      const tagFilter = toTagFilter(tags);
      return tagFilter === null
        ? { state: "noScanData" }
        : this.readProducts(http, (page) => productsRequest(tagFilter, page));
    });
  }

  /** Products that carry a tag containing `text`, case-insensitive, of the configured Product Type. */
  listProductsWithTagText(text: string): Promise<DefectDojoResult<DefectDojoProduct[]>> {
    return this.run<DefectDojoProduct[]>(async (http) =>
      text === "" ? { state: "noScanData" } : this.readProducts(http, (page) => productsByTagTextRequest(text, page))
    );
  }

  /**
   * Tests that carry every one of `filter.tags` and one of `filter.anyTags`, of the configured Product Type, with their
   * engagement and product. Tags are lower-cased; `branchTag` and `scanType` match exactly.
   */
  listTests(filter: DefectDojoTestsFilter): Promise<DefectDojoResult<DefectDojoTest[]>> {
    return this.run<DefectDojoTest[]>(async (http) => {
      const request = testsRequestOf(filter);
      if (request === null) {
        return { state: "noScanData" };
      }

      const { rows, related: engagements } = await this.readAll(http, request, testRowSchema, {
        field: "engagement",
        schema: testEngagementSchema,
      });

      const tests = this.ownTests(rows, engagements);

      return tests.length > 0 ? { state: "data", data: tests } : { state: "noScanData" };
    });
  }

  /**
   * Whether a test of the configured Product Type carries the tags of `filter`. Reads the tests page by page until
   * it finds one: the tests list has no Product Type filter.
   */
  hasTests(filter: DefectDojoTestsFilter): Promise<DefectDojoResult<boolean>> {
    return this.run<boolean>(async (http) => {
      const request = testsRequestOf(filter);
      if (request === null) {
        return { state: "data", data: false };
      }

      const pageSchema = listPageSchema(testRowSchema, "engagement", testEngagementSchema);
      for await (const page of this.readPages(http, request, pageSchema)) {
        const engagements = page.prefetch?.engagement ?? {};
        if (page.results.some((test) => this.isOwnProductType(engagements[String(test.engagement)]))) {
          return { state: "data", data: true };
        }
      }
      return { state: "data", data: false };
    });
  }

  /**
   * The open test of the configured Product Type that carries the tags of `filter` and was updated last, a test of the
   * higher id when two share the time. Reads the tests newest first, page by page, until a page holds an open test or
   * `NEWEST_OPEN_TEST_MAX_PAGES` pages are read: the tests list has no filter for a closed test or for the Product Type.
   *
   * `noScanData`: no test of the Product Type carries the tags. `open: null`: tests exist and none of the newest is open.
   */
  newestOpenTest(filter: DefectDojoTestsFilter): Promise<DefectDojoResult<DefectDojoNewestOpenTest>> {
    return this.run<DefectDojoNewestOpenTest>(async (http) => {
      const request = testsRequestOf(filter, { newestFirst: true });
      if (request === null) {
        return { state: "noScanData" };
      }

      const pageSchema = listPageSchema(testRowSchema, "engagement", testEngagementSchema);
      let sawTest = false;
      let pagesRead = 0;
      for await (const page of this.readPages(http, request, pageSchema)) {
        const tests = this.ownTests(page.results, page.prefetch?.engagement ?? {});
        sawTest ||= tests.length > 0;

        const open = tests
          .filter((test) => !test.closed)
          .reduce<DefectDojoTest | null>((newest, test) => newerTest(newest, test), null);
        if (open !== null) {
          return { state: "data", data: { open } };
        }
        if (++pagesRead >= NEWEST_OPEN_TEST_MAX_PAGES) {
          break;
        }
      }
      return sawTest ? { state: "data", data: { open: null } } : { state: "noScanData" };
    });
  }

  /**
   * Findings of a set of products or of one test, counted by severity in one request (API v3), duplicates left out.
   * `state` defaults to `active`; `any` counts the findings of every state, `active` stays the active ones. `any` and
   * the triaged states also count the findings of closed runtime tests: a close mitigates them, and the flags of a
   * triaged finding outlive it. Pages count the active findings.
   *
   * `noScanData`: an empty set of products, or a test that does not exist. A test or product without findings
   * counts zero. DefectDojo answers zero for an unknown id as well, so a test with no finding is looked up, unless
   * `testExists` says the caller knows it exists, as a test of a list does.
   */
  getSeverityCounts(
    scope: DefectDojoScope,
    options: { state?: DefectDojoFindingStateFilter; testExists?: boolean } = {}
  ): Promise<DefectDojoResult<DefectDojoSeverityCounts>> {
    return this.run<DefectDojoSeverityCounts>(async (http) => {
      if (hasNoProducts(scope)) {
        return { state: "noScanData" };
      }

      const answer = await this.get(http, countsRequest(scope, options.state ?? "active"), countsAnswerSchema);
      const counts = answer.meta.counts;

      if (
        "testId" in scope &&
        counts.total === 0 &&
        !options.testExists &&
        !(await this.testExists(http, scope.testId))
      ) {
        return { state: "noScanData" };
      }

      return { state: "data", data: counts };
    });
  }

  /**
   * One page of the findings of a set of products, of one test, or of the tests that carry tags, most severe first,
   * with the allow-listed fields. Duplicates are not listed; `state` defaults to `active`. A page has at most
   * `FINDINGS_MAX_PAGE_SIZE` rows.
   *
   * `scanTypes` selects findings by the test type of their test, looked up once and cached: DefectDojo ignores a
   * filter by scan type name. The ids of a product or test scope come from `listProducts` and `listTests`, which keep
   * the Product Type; a tag scope sends the id of the Product Type, looked up and cached the same way.
   * `noScanData`: no set of products, a test that does not exist, tags that no stored tag matches, no test type for
   * any of the scan types, or no Product Type of the configured name.
   */
  listFindings(query: DefectDojoFindingsQuery): Promise<DefectDojoResult<DefectDojoFindingsPage>> {
    return this.run<DefectDojoFindingsPage>(async (http) => {
      const scope = toRequestScope(query.scope);
      if (scope === null) {
        return { state: "noScanData" };
      }

      const scanTypes = [...new Set(query.scanTypes ?? [])];
      const [productTypeId, ...found] = await Promise.all([
        "testTags" in scope ? this.findProductTypeId(http) : undefined,
        ...scanTypes.map((scanType) => this.findIdByName(http, testTypeIdCache, testTypeRequest(scanType), scanType)),
      ]);
      const testTypeIds = found.filter((id): id is number => id !== null);
      if (productTypeId === null || (scanTypes.length > 0 && testTypeIds.length === 0)) {
        return { state: "noScanData" };
      }

      const request = findingsRequest({
        scope,
        withTests: query.withTests,
        productTypeId,
        state: query.state ?? "active",
        severities: query.severities ?? [],
        testTypeIds,
        search: query.search,
        limit: Math.min(Math.max(query.limit ?? FINDINGS_MAX_PAGE_SIZE, 1), FINDINGS_MAX_PAGE_SIZE),
        offset: Math.max(query.offset ?? 0, 0),
      });

      let page;
      try {
        page = await this.get(http, request, findingsPageSchema);
      } catch (error) {
        if ("testId" in scope && isUnknownTest(error)) {
          return { state: "noScanData" };
        }
        throw error;
      }

      return {
        state: "data",
        data: {
          total: page.count,
          findings: page.results.map((row) => this.toFinding(row)),
          tests: Object.values(page.prefetch?.test ?? {}).map((test) => this.toFindingTest(test)),
        },
      };
    });
  }

  private toFindingTest(test: TestRow): DefectDojoFindingTest {
    const level = levelOfScanType(test.scan_type);
    const buildId = test.build_id ?? "";

    return {
      id: test.id,
      title: test.title ?? test.scan_type,
      scanType: test.scan_type,
      level,
      branchTag: test.branch_tag ?? "",
      commitHash: test.commit_hash ?? "",
      version: test.version ?? "",
      buildId,
      closed: level === "runtime" && buildId === "",
      tags: test.tags,
      created: test.created,
      updated: test.updated,
      url: this.url("test", test.id),
    };
  }

  private toTest(test: TestRow, engagement: TestEngagement): DefectDojoTest {
    return {
      ...this.toFindingTest(test),
      engagement: { id: engagement.id, name: engagement.name, url: this.url("engagement", engagement.id) },
      product: {
        id: engagement.product.id,
        name: engagement.product.name,
        url: this.url("asset", engagement.product.id),
      },
    };
  }

  /** The tests of the rows that belong to the configured Product Type; `engagements` holds the prefetched ones by id. */
  private ownTests(rows: readonly TestRow[], engagements: Record<string, TestEngagement>): DefectDojoTest[] {
    return rows.flatMap((row) => {
      const engagement = engagements[String(row.engagement)];
      return this.isOwnProductType(engagement) ? [this.toTest(row, engagement)] : [];
    });
  }

  private isOwnProductType(engagement: TestEngagement | undefined): engagement is TestEngagement {
    return engagement?.product.prod_type.name === this.productType;
  }

  private async readProducts(
    http: HttpService,
    request: (page: ListPage) => DefectDojoRequest
  ): Promise<DefectDojoResult<DefectDojoProduct[]>> {
    const { rows, related: productTypes } = await this.readAll(http, request, productRowSchema, {
      field: "prod_type",
      schema: productTypeRefSchema,
    });

    const products = rows
      .filter((product) => productTypes[String(product.prod_type)]?.name === this.productType)
      .map((product) => ({
        id: product.id,
        name: product.name,
        tags: product.tags,
        url: this.url("asset", product.id),
      }));

    return products.length > 0 ? { state: "data", data: products } : { state: "noScanData" };
  }

  /** Copies the fields of the allow-list. Nothing else of the row is passed on. */
  private toFinding(row: FindingRow): DefectDojoFinding {
    const { test } = row.related_fields;

    return {
      id: row.id,
      title: row.title,
      severity: row.severity,
      active: row.active,
      verified: row.verified,
      duplicate: row.duplicate,
      falsePositive: row.false_p,
      outOfScope: row.out_of_scope,
      riskAccepted: row.risk_accepted,
      mitigated: row.is_mitigated,
      underReview: row.under_review,
      date: row.date ?? null,
      created: row.created ?? null,
      updated: row.updated ?? null,
      mitigatedAt: row.mitigated ?? null,
      componentName: row.component_name ?? null,
      componentVersion: row.component_version ?? null,
      vulnerabilityIds: (row.vulnerability_ids ?? []).map((item) => item.vulnerability_id),
      filePath: row.file_path ?? null,
      line: row.line ?? null,
      service: row.service ?? null,
      fixAvailable: row.fix_available ?? null,
      fixVersion: row.fix_version ?? null,
      url: this.url("finding", row.id),
      test: { id: test.id, url: this.url("test", test.id) },
      engagement: { id: test.engagement.id, url: this.url("engagement", test.engagement.id) },
      product: { id: test.engagement.product.id, url: this.url("asset", test.engagement.product.id) },
    };
  }

  private findProductTypeId(http: HttpService): Promise<number | null> {
    return this.findIdByName(http, productTypeIdCache, productTypeRequest(this.productType), this.productType);
  }

  /** Id of the row of `name` in a lookup list, or `null` when DefectDojo has none. */
  private async findIdByName(
    http: HttpService,
    cache: TtlCache<number>,
    request: DefectDojoRequest,
    name: string
  ): Promise<number | null> {
    try {
      return await cache.getOrLoad(`${this.apiBaseURL}\n${name}`, async () => {
        const page = await this.get(http, request, namedRowsPageSchema);
        const row = page.results.find((candidate) => candidate.name === name);
        if (!row) {
          // A rejected load is not cached.
          throw new NamedRowNotFound();
        }
        return row.id;
      });
    } catch (error) {
      if (error instanceof NamedRowNotFound) {
        return null;
      }
      throw error;
    }
  }

  private async testExists(http: HttpService, testId: number): Promise<boolean> {
    try {
      await this.get(http, testRequest(testId), testSchema);
      return true;
    } catch (error) {
      if (error instanceof HttpStatusError && error.status === 404) {
        return false;
      }
      throw error;
    }
  }

  /**
   * Runs a read and maps its failures to a state.
   *
   * A timeout, a refused or dropped connection, a request that cannot be built from the settings and any non-2xx
   * answer (a rejected token included) are `unreachable`. Any other failure throws a generic error. Nothing of a
   * failure reaches the browser. The server log names it; for a non-2xx answer the shared HTTP client also logs
   * the URL and the body.
   */
  private async run<T>(read: (http: HttpService) => Promise<DefectDojoResult<T>>): Promise<DefectDojoResult<T>> {
    if (!this.http) {
      return { state: "notConfigured" };
    }

    try {
      return await read(this.http);
    } catch (error) {
      if (error instanceof HttpError || error instanceof InvalidRequest) {
        console.error(`[${DEFECTDOJO_SERVICE_NAME}] unreachable: ${describeFailure(error)}`);
        return { state: "unreachable" };
      }

      const unexpectedAnswer = error instanceof ZodError || error instanceof SyntaxError;
      console.error(`[${DEFECTDOJO_SERVICE_NAME}] ${unexpectedAnswer ? "unexpected answer" : "read failed"}:`, error);
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: `${DEFECTDOJO_SERVICE_NAME} ${unexpectedAnswer ? "returned an unexpected answer" : "read failed"}`,
        cause: error,
      });
    }
  }

  /**
   * One GET request. `fetch` builds the URL and the headers from the settings: a bad address or token makes it
   * throw a TypeError that quotes them, so the TypeError is replaced by an error without text.
   */
  private async get<T>(http: HttpService, { path, query }: DefectDojoRequest, schema: ZodType<T>): Promise<T> {
    try {
      return await http.json(path, { query, schema });
    } catch (error) {
      throw error instanceof TypeError ? new InvalidRequest() : error;
    }
  }

  /** The pages of a list in order, until every row is read. The requests are ordered, so pages do not overlap. */
  private async *readPages<Page extends { count: number; results: readonly unknown[] }>(
    http: HttpService,
    request: (page: ListPage) => DefectDojoRequest,
    pageSchema: ZodType<Page>
  ): AsyncGenerator<Page> {
    for (let rowsRead = 0; ;) {
      const page = await this.get(http, request({ limit: this.listPageSize, offset: rowsRead }), pageSchema);
      yield page;
      rowsRead += page.results.length;
      if (page.results.length === 0 || rowsRead >= page.count) {
        return;
      }
    }
  }

  /**
   * Reads every row of a list. A row that still comes twice is kept once. `related` holds the objects of the
   * prefetch field of every page by id.
   */
  private async readAll<RowSchema extends ZodType<{ id: number }>, RelatedSchema extends ZodTypeAny>(
    http: HttpService,
    request: (page: ListPage) => DefectDojoRequest,
    rowSchema: RowSchema,
    prefetch: { field: string; schema: RelatedSchema }
  ): Promise<{ rows: RowSchema["_output"][]; related: Record<string, RelatedSchema["_output"]> }> {
    const rows = new Map<number, RowSchema["_output"]>();
    const related: Record<string, RelatedSchema["_output"]> = {};

    for await (const page of this.readPages(
      http,
      request,
      listPageSchema(rowSchema, prefetch.field, prefetch.schema)
    )) {
      for (const row of page.results) {
        rows.set(row.id, row);
      }
      Object.assign(related, page.prefetch?.[prefetch.field]);
    }
    return { rows: [...rows.values()], related };
  }

  private url(kind: "asset" | "test" | "engagement" | "finding", id: number): string {
    return `${this.webBaseURL}/${kind}/${id}`;
  }
}

/** An empty set of products: DefectDojo would answer with the findings of every product. */
function hasNoProducts(scope: DefectDojoScope): boolean {
  return "productIds" in scope && scope.productIds.length === 0;
}

/**
 * The scope with its tags as filter values, or `null` when it can match nothing: an empty set of products, or tags
 * that no stored tag matches. An empty `any` is no condition.
 */
function toRequestScope(scope: DefectDojoFindingsScope): FindingsRequestScope | null {
  if (!("testTags" in scope)) {
    return hasNoProducts(scope) ? null : scope;
  }

  const all = toTagFilter(scope.testTags.all);
  const any = toOptionalTagFilter(scope.testTags.any);
  return all === null || any === null ? null : { testTags: { all, any } };
}

/** The candidate was updated later than the kept test, or at the same time and has the higher id. */
export function isNewerTest(
  candidate: Pick<DefectDojoTest, "updated" | "id">,
  kept: Pick<DefectDojoTest, "updated" | "id">
): boolean {
  const byTime = Date.parse(candidate.updated) - Date.parse(kept.updated);
  return byTime === 0 ? candidate.id > kept.id : byTime > 0;
}

function newerTest(newest: DefectDojoTest | null, test: DefectDojoTest): DefectDojoTest {
  return newest === null || isNewerTest(test, newest) ? test : newest;
}

/** The request of a tests list by its tags, or `null` when it can match nothing or would select every test. */
function testsRequestOf(
  filter: DefectDojoTestsFilter,
  { newestFirst }: { newestFirst?: boolean } = {}
): ((page: ListPage) => DefectDojoRequest) | null {
  const tagFilter = toOptionalTagFilter(filter.tags);
  const anyTagFilter = toOptionalTagFilter(filter.anyTags);
  // The transport drops an empty value, so tests of every branch or scan type would match.
  if (
    tagFilter === null ||
    anyTagFilter === null ||
    (tagFilter === undefined && anyTagFilter === undefined) ||
    [filter.branchTag, filter.scanType].some((value) => value === "")
  ) {
    return null;
  }
  return (page) =>
    testsRequest(
      { tagFilter, anyTagFilter, branchTag: filter.branchTag, scanType: filter.scanType, newestFirst },
      page
    );
}

/** DefectDojo answers 400 with a `test` entry to a test id that does not exist. */
function isUnknownTest(error: unknown): boolean {
  if (!(error instanceof HttpStatusError) || error.status !== 400) {
    return false;
  }
  try {
    return Array.isArray((JSON.parse(error.body) as { test?: unknown } | null)?.test);
  } catch {
    return false;
  }
}

/** The message of a transport failure and the code of the system error under it, such as ECONNREFUSED. */
function describeFailure(error: Error): string {
  const code = ((error.cause as Error | undefined)?.cause as { code?: unknown } | undefined)?.code;
  return typeof code === "string" ? `${error.message} (${code})` : error.message;
}
