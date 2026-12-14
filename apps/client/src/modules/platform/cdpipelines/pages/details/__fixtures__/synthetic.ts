// SYNTHETIC data, not recorded on the testbed: the states and volumes it does not hold, derived from the recording of
// CDPipeline demo or written out here.
import { pipelineEnvironmentsSchema, type PipelineEnvironmentRuntime, type SeverityCounts } from "@my-project/shared";
import { ASSET_URL, dataRuntime } from "./runtimes";
import { RECORDED, environmentsOf, type Answer } from "./seed";

function answerOfRuntimes(environments: readonly (readonly [string, PipelineEnvironmentRuntime])[]): Answer {
  return {
    input: RECORDED.input,
    environments: pipelineEnvironmentsSchema.parse({
      state: "data",
      environments: environments.map(([stage, runtime]) => ({ stage, runtime })),
    }),
  };
}

/** The recording, each Environment's runtime passed through `change`. */
const recordingWith = (change: (stage: string, runtime: PipelineEnvironmentRuntime) => PipelineEnvironmentRuntime) =>
  answerOfRuntimes(environmentsOf(RECORDED).map(({ stage, runtime }) => [stage, change(stage, runtime)] as const));

/** qa with every active finding triaged: the namespace has a scan and nothing active in it. */
export const syntheticClean = recordingWith((stage, runtime) =>
  stage === "qa" && runtime.state === "data"
    ? { state: "clean", url: runtime.url, lastUpload: runtime.lastUpload, secretsScanned: true }
    : runtime
);

/** dev and qa without Critical or High: dev holds lower levels only, qa only exposed secrets; prod holds both levels. */
export const syntheticZeroCriticalHigh = answerOfRuntimes([
  ["dev", dataRuntime({ Medium: 6, Low: 3, Info: 12 })],
  ["qa", dataRuntime({}, { High: 2, Medium: 1 })],
  ["prod", dataRuntime({ Critical: 1, High: 2, Medium: 4 })],
]);

/** Four-digit counts, and exposed secrets from a list cut at its limit: 112+. */
const FOUR_DIGIT = dataRuntime(
  { Critical: 1284, High: 1402, Medium: 310, Low: 74, Info: 30 },
  { Critical: 4, High: 60, Medium: 48 },
  true
);

/** Core volume: six running Environments of hundreds to thousands of active findings each; prod as `FOUR_DIGIT`, dr stopped. */
export const syntheticCoreVolume = answerOfRuntimes([
  ["dev", dataRuntime({ Critical: 12, High: 82, Medium: 164, Low: 82, Info: 70 }, { High: 3, Medium: 2 })],
  ["qa", dataRuntime({ High: 128, Medium: 288, Low: 128, Info: 96 })],
  ["uat", dataRuntime({ Critical: 12, High: 207, Medium: 460, Low: 287, Info: 184 }, { Medium: 6 })],
  ["staging", dataRuntime({ Medium: 1320, Low: 720, Info: 360 }, { High: 11, Medium: 4 })],
  ["prod", FOUR_DIGIT],
  ["prod-eu", dataRuntime({ High: 334, Medium: 1390, Low: 834, Info: 222 })],
  ["dr", { state: "notRunning", url: ASSET_URL }],
]);

/** Nine-digit counts: figures wider than the widest card. */
const NINE_DIGIT = dataRuntime(
  { Critical: 128402513, High: 140264377, Medium: 310, Low: 74, Info: 30 },
  { High: 112000000 },
  true
);

/** The recording with the runtime of prod replaced. */
const recordingWithProd = (prod: PipelineEnvironmentRuntime) =>
  recordingWith((stage, runtime) => (stage === "prod" ? prod : runtime));

/** The recording with prod at four-digit counts. */
export const syntheticFourDigit = recordingWithProd(FOUR_DIGIT);

/** The recording with prod at nine-digit counts. */
export const syntheticTooWideFigures = recordingWithProd(NINE_DIGIT);

/**
 * Eight Environments, more than a row shows at the widths of the stories: Critical far to the right (prod, prod-eu),
 * High on dev, at the left edge, and on perf, the nearest card before the Critical ones. Without `serious` the same
 * with Critical and High at 0, so that no width and no scroll shows a cue.
 */
export function syntheticEightEnvironments({ serious }: { serious: boolean }): Answer {
  const row = (
    [Critical, High, Medium, Low, Info]: readonly number[],
    secrets: Partial<SeverityCounts> = {},
    cut = false
  ) => dataRuntime(serious ? { Critical, High, Medium, Low, Info } : { Medium, Low, Info }, secrets, cut);

  return answerOfRuntimes([
    ["dev", row([0, 3, 12, 5, 0], { High: 1, Medium: 1 })],
    ["qa", row([0, 0, 6, 2, 0])],
    ["uat", row([0, 0, 9, 4, 3])],
    ["staging", row([0, 0, 14, 6, 0], { Medium: 3 })],
    ["perf", row([0, 2, 8, 1, 0])],
    ["prod", row([1, 4, 20, 7, 2], { Critical: 2, High: 3 }, true)],
    ["prod-eu", row([2, 1, 10, 3, 0])],
    ["dr", row([0, 0, 0, 0, 4])],
  ]);
}
