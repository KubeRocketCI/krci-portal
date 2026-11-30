import type { PipelineEnvironmentRuntime, PipelineEnvironments } from "@my-project/shared";
import { outageOf } from "../../../clients/defectDojo/index.js";
import { mapWithConcurrency } from "../../../utils/mapWithConcurrency/index.js";
import { COUNT_CONCURRENCY } from "../codebaseFindings/compose.js";
import { namespaceTags } from "../codebaseFindings/runtime.js";
import { TAG_KEY, formatTag } from "../codebaseFindings/tags.js";
import { openRuntimeTests, readRuntimeTests, runtimeOf, type OpenRuntimeTests } from "../environmentSummary/runtime.js";
import type { EnvironmentSummarySource } from "../environmentSummary/source.js";
import type { PlatformStage } from "../platformFindings/facts.js";
import { placeKey } from "../platformFindings/scope.js";
import { NO_SECRETS, readSecretCounts, type SecretCounts } from "../securityOverview/namespaceCounts.js";
import { countEach } from "../securityOverview/source.js";

/** Stages of one cluster and namespace share its namespace product. */
const placeOf = ({ clusterName, namespace }: PlatformStage) => placeKey({ cluster: clusterName, namespace });

type PlaceTests = { state: "noScanData" } | OpenRuntimeTests;

async function readPlaceTests(source: EnvironmentSummarySource, stage: PlatformStage): Promise<PlaceTests> {
  const tests = await readRuntimeTests(source, namespaceTags(stage));
  return tests.length === 0 ? { state: "noScanData" } : openRuntimeTests(tests);
}

/**
 * One list of the exposed secrets of every place with an open ExposedSecretReport test, by the namespace tags only: a
 * cluster tag would select every secret of its cluster. Keyed by product id, so a namespace of the same name on another
 * cluster counts for none of them.
 */
async function readSecrets(
  source: EnvironmentSummarySource,
  places: readonly PlatformStage[],
  placeTests: readonly PlaceTests[]
): Promise<SecretCounts> {
  const withSecrets = places.filter((_, index) => {
    const tests = placeTests[index];
    return tests.state === "running" && tests.withSecrets;
  });
  if (withSecrets.length === 0) {
    return NO_SECRETS;
  }
  const any = [...new Set(withSecrets.map(({ namespace }) => formatTag(TAG_KEY.namespace, namespace)))];
  return readSecretCounts(source, "active", { all: [], any });
}

/**
 * The runtime of each Environment of a CDPipeline, counted as its Stage page counts it. Any failed read makes the whole
 * answer unreachable or not configured: no partial data.
 */
export async function composePipelineEnvironments(
  source: EnvironmentSummarySource,
  stages: readonly PlatformStage[]
): Promise<PipelineEnvironments> {
  try {
    const keys = stages.map(placeOf);
    const placeKeys = [...new Set(keys)];
    const places = placeKeys.map((key) => stages[keys.indexOf(key)]);

    const placeTests = await mapWithConcurrency(places, COUNT_CONCURRENCY, (place) => readPlaceTests(source, place));
    const running = placeTests.flatMap((tests) => (tests.state === "running" ? [tests] : []));
    const [counts, secrets] = await Promise.all([
      countEach(
        source,
        running.map(({ productIds }) => ({ productIds })),
        { state: "active" }
      ),
      readSecrets(source, places, placeTests),
    ]);

    const runtimes = placeTests.map((tests): PipelineEnvironmentRuntime =>
      tests.state === "running" ? runtimeOf(tests, counts[running.indexOf(tests)], secrets) : tests
    );

    return {
      state: "data",
      environments: stages.map((stage, index) => ({
        stage: stage.stage,
        runtime: runtimes[placeKeys.indexOf(keys[index])],
      })),
    };
  } catch (error) {
    return outageOf(error);
  }
}
