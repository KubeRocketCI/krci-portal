import { hasActiveFindings, type EnvironmentRuntime, type SeverityCounts } from "@my-project/shared";
import { dataOf, type DefectDojoTest } from "../../../clients/defectDojo/index.js";
import { isNewer, latestDate } from "../codebaseFindings/scans.js";
import { TAG_KEY, tagValue } from "../codebaseFindings/tags.js";
import { SECRET_LIST } from "../platformFindings/list.js";
import {
  NO_SECRETS,
  readSecretCounts,
  splitOffSecrets,
  type SecretCounts,
} from "../securityOverview/namespaceCounts.js";
import { countEach } from "../securityOverview/source.js";
import type { EnvironmentSummarySource } from "./source.js";

export type OpenRuntimeTests =
  | { state: "notRunning"; url: string }
  | {
      state: "running";
      url: string;
      lastUpload: string;
      productIds: number[];
      /** An open ExposedSecretReport test: the count of the products holds exposed secrets. */
      withSecrets: boolean;
    };

type RunningRuntimeTests = Extract<OpenRuntimeTests, { state: "running" }>;

/**
 * `tags`: the namespace tags, or `anyTags`: the cluster tags of several namespaces. A CI scan may carry them too; only
 * the security operator's tests are the runtime.
 */
export async function readRuntimeTests(
  source: Pick<EnvironmentSummarySource, "listTests">,
  tags: readonly string[],
  anyTags?: readonly string[]
): Promise<DefectDojoTest[]> {
  return (dataOf(await source.listTests({ tags, anyTags })) ?? []).filter((test) => test.level === "runtime");
}

function isSecretsTest(test: DefectDojoTest): boolean {
  return tagValue(test.tags, TAG_KEY.reportKind) === SECRET_LIST.reportKind;
}

/** A stale product keeps its old tests: the newest test belongs to the product in use. */
function newestOf(tests: readonly DefectDojoTest[]): DefectDojoTest {
  return tests.reduce(
    (newest, test) =>
      isNewer({ date: test.updated, testId: test.id }, { date: newest.updated, testId: newest.id }) ? test : newest,
    tests[0]
  );
}

/** `tests`: the runtime tests of one namespace, at least one. */
export function openRuntimeTests(tests: readonly DefectDojoTest[]): OpenRuntimeTests {
  const open = tests.filter((test) => !test.closed);
  const { url } = newestOf(open.length > 0 ? open : tests).product;
  const lastUpload = latestDate(open.map((test) => test.updated));
  if (lastUpload === null) {
    return { state: "notRunning", url };
  }
  return {
    state: "running",
    url,
    lastUpload,
    productIds: [...new Set(open.map((test) => test.product.id))],
    withSecrets: open.some(isSecretsTest),
  };
}

/** The runtime of a running namespace from the count of its products, the exposed secrets split off as on Security > Overview. */
export function runtimeOf(
  { url, lastUpload, productIds, withSecrets }: RunningRuntimeTests,
  productCounts: Readonly<SeverityCounts>,
  secrets: SecretCounts
): EnvironmentRuntime {
  const read = withSecrets ? secrets : NO_SECRETS;
  const counts = splitOffSecrets(productIds, productCounts, read);
  if (!hasActiveFindings(counts.vulnerabilities) && !hasActiveFindings(counts.secrets)) {
    return { state: "clean", url, lastUpload, secretsScanned: withSecrets };
  }
  return { state: "data", url, ...counts, secretsTruncated: read.truncated, secretsScanned: withSecrets, lastUpload };
}

/** The runtime of one namespace, its exposed secrets read from a list of its own. */
export async function readRuntime(
  source: EnvironmentSummarySource,
  tags: readonly string[],
  tests: readonly DefectDojoTest[]
): Promise<EnvironmentRuntime> {
  const open = openRuntimeTests(tests);
  if (open.state === "notRunning") {
    return open;
  }

  const [[productCounts], secrets] = await Promise.all([
    countEach(source, [{ productIds: open.productIds }], { state: "active" }),
    open.withSecrets ? readSecretCounts(source, "active", { all: tags }) : NO_SECRETS,
  ]);
  return runtimeOf(open, productCounts, secrets);
}
