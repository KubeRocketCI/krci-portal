import {
  compareOverviewNamespaces,
  type OverviewNamespace,
  type SecurityOverview,
  type SecurityOverviewRequest,
  type SeverityCounts,
} from "@my-project/shared";
import {
  dataOf,
  type DefectDojoProduct,
  type DefectDojoResult,
  type DefectDojoTest,
} from "../../../clients/defectDojo/index.js";
import { groupBy } from "../../../utils/groupBy/index.js";
import { latestDate } from "../codebaseFindings/scans.js";
import { TAG_KEY, formatTag, tagValue } from "../codebaseFindings/tags.js";
import { openRuntimeTests, readRuntimeTests } from "../environmentSummary/runtime.js";
import { sortedUnique, type PlatformFacts } from "../platformFindings/facts.js";
import {
  NAMESPACE_PRODUCT_TAG_TEXT,
  findingsScopeOf,
  namespaceOf,
  placeKey,
  type Place,
} from "../platformFindings/scope.js";
import { createOverviewCache } from "./cache.js";
import { readSecretCounts, splitOffSecrets } from "./namespaceCounts.js";
import { countEach, type SecurityOverviewSource } from "./source.js";

/** What the runtime tests of a namespace product say in the answer. */
type ProductRuntime = Pick<NonNullable<OverviewNamespace["product"]>, "lastUpload" | "notRunning" | "secretsScanned">;

/** A namespace product with the findings of the state, the exposed secrets apart. */
export interface NamespaceProductCounts {
  product: DefectDojoProduct;
  /** The cluster and namespace its tags name. */
  place: Place;
  vulnerabilities: SeverityCounts;
  secrets: SeverityCounts;
  runtime: ProductRuntime;
  /** The newest update of any of its runtime tests, open or closed: it picks the product in use of a place. */
  newestTest: string | null;
}

/** `tests`: the runtime tests of one product. Its exposed-secrets scan is the open one that `openRuntimeTests` finds. */
function productRuntimeOf(tests: readonly DefectDojoTest[]): Pick<NamespaceProductCounts, "runtime" | "newestTest"> {
  if (tests.length === 0) {
    return { runtime: { lastUpload: null, notRunning: false, secretsScanned: false }, newestTest: null };
  }
  const newestTest = latestDate(tests.map((test) => test.updated));
  const open = openRuntimeTests(tests);
  const runtime =
    open.state === "notRunning"
      ? { lastUpload: null, notRunning: true, secretsScanned: false }
      : { lastUpload: open.lastUpload, notRunning: false, secretsScanned: open.withSecrets };
  return { runtime, newestTest };
}

/** What the Runtime part reads from DefectDojo. The same for every caller: no Kubernetes value is in it. */
export interface RuntimePart {
  namespaceProducts: NamespaceProductCounts[];
  secretsTruncated: boolean;
}

async function readRuntimePart(
  source: SecurityOverviewSource,
  state: SecurityOverviewRequest["state"]
): Promise<DefectDojoResult<RuntimePart>> {
  const products = dataOf(await source.listProductsWithTagText(NAMESPACE_PRODUCT_TAG_TEXT)) ?? [];
  const namespaceProducts = products.flatMap((product) => {
    const place = namespaceOf(product);
    return place ? [{ product, place }] : [];
  });
  if (namespaceProducts.length === 0) {
    return { state: "noScanData" };
  }

  const clusterTags = sortedUnique(namespaceProducts.map(({ place }) => formatTag(TAG_KEY.cluster, place.cluster)));
  const [counts, secrets, runtimeTests] = await Promise.all([
    countEach(
      source,
      namespaceProducts.map(({ product }) => ({ productIds: [product.id] })),
      { state }
    ),
    readSecretCounts(source, state),
    readRuntimeTests(source, [], clusterTags),
  ]);
  const testsOfProduct = groupBy(
    runtimeTests,
    (test) => String(test.product.id),
    (test) => test
  );

  return {
    state: "data",
    data: {
      namespaceProducts: namespaceProducts.map(({ product, place }, index) => ({
        product,
        place,
        ...splitOffSecrets([product.id], counts[index], secrets),
        ...productRuntimeOf(testsOfProduct.get(String(product.id)) ?? []),
      })),
      secretsTruncated: secrets.truncated,
    },
  };
}

/** No date, or one that does not parse, comes before every date; `isNewer` of the scans takes two dates that exist. */
function timeOf(iso: string | null): number {
  const time = iso === null ? Number.NaN : Date.parse(iso);
  return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
}

function compareDates(a: string | null, b: string | null): number {
  const at = timeOf(a);
  const bt = timeOf(b);
  if (at === bt) return 0;
  return at < bt ? -1 : 1;
}

/**
 * Of two products that carry the tags of one place (a stale one keeps its old tests), the one in use: the one with an
 * open test; of two, the one with the newer open test, as the Environment summary picks; else the one with the newer
 * test; then the newer product.
 */
function isInUseRather(candidate: NamespaceProductCounts, kept: NamespaceProductCounts): boolean {
  const { lastUpload } = candidate.runtime;
  const keptUpload = kept.runtime.lastUpload;
  const running = Number(lastUpload !== null) - Number(keptUpload !== null);
  const newer =
    lastUpload !== null && keptUpload !== null
      ? compareDates(lastUpload, keptUpload)
      : compareDates(candidate.newestTest, kept.newestTest);
  return (running || newer || candidate.product.id - kept.product.id) > 0;
}

const runtimeCache = createOverviewCache<RuntimePart>();

export function loadRuntimePart(
  source: SecurityOverviewSource,
  state: SecurityOverviewRequest["state"]
): Promise<DefectDojoResult<RuntimePart>> {
  return runtimeCache.read(`${source.cacheScope}\n${state}`, () => readRuntimePart(source, state));
}

/** The namespaces of the scope with the counts of their namespace products, for the caller's Stages. */
export function toSecurityOverview(
  facts: Pick<PlatformFacts, "stages">,
  part: DefectDojoResult<RuntimePart>,
  installationNamespace: string
): SecurityOverview {
  if (part.state !== "data") {
    return part;
  }
  const { namespaceProducts, secretsTruncated } = part.data;
  const scope = findingsScopeOf(
    facts,
    namespaceProducts.map(({ place }) => place)
  );
  const byPlace = new Map<string, NamespaceProductCounts>();
  for (const entry of namespaceProducts) {
    const kept = byPlace.get(placeKey(entry.place));
    if (!kept || isInUseRather(entry, kept)) {
      byPlace.set(placeKey(entry.place), entry);
    }
  }
  const namespaces = scope.namespaces
    .map((option): OverviewNamespace => {
      const entry = byPlace.get(placeKey(option));
      return {
        ...option,
        managed: entry !== undefined && tagValue(entry.product.tags, TAG_KEY.tenant) === installationNamespace,
        product: entry
          ? {
              url: entry.product.url,
              vulnerabilities: entry.vulnerabilities,
              secrets: entry.secrets,
              ...entry.runtime,
            }
          : null,
      };
    })
    .sort(compareOverviewNamespaces());

  return { ...scope, namespaces, secretsTruncated };
}
