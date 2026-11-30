/**
 * Records the Storybook data of the Environments tab of the CDPipeline page from the testbed.
 *
 * Writes apps/client/src/modules/platform/cdpipelines/pages/details/__fixtures__/testbed.json: the answer of
 * `defectDojo.getPipelineEnvironments` for the CDPipeline `INPUT`, composed by the server code against the live
 * DefectDojo of the testbed and the Stages of a `kubectl get -o json` dump, read through the same code the procedure
 * uses; then the answers with DefectDojo not configured and unreachable. The DefectDojo address is written as
 * `ANSWER_ORIGIN` in every link. The script fails when the output holds the token or the address it read from.
 * The stories Clean, NotRunning and NoScanData need states the testbed lacks: qa clean (its active runtime findings
 * marked false positive), and in the dump a Stage stopped whose namespace has closed runtime tests only and a Stage
 * nightly whose namespace has none.
 *
 * Run from packages/trpc, with the portal's DefectDojo user (not staff, Product Type KubeRocketCI only):
 *   kubectl -n defectdojo port-forward svc/defectdojo-django <port>:80
 *   kubectl -n krci get stages.v2.edp.epam.com -o json > "$TMPDIR/krci-stages.json"
 *   DEFECTDOJO_URL=http://localhost:<port> \
 *   DEFECTDOJO_TOKEN=$(kubectl -n krci get secret krci-portal-defectdojo -o jsonpath='{.data.token}' | base64 -d) \
 *     pnpm exec tsx scripts/record-cdpipeline-fixtures.ts --k8s-file "$TMPDIR/krci-stages.json"
 * The host is localhost: DefectDojo answers 400 to 127.0.0.1.
 */
import { resolve } from "node:path";
import type { PipelineEnvironments, PipelineEnvironmentsInput } from "@my-project/shared";
import { ANSWER_ORIGIN } from "../src/clients/defectDojo/__fixtures__/answers.js";
import { DefectDojoClient } from "../src/clients/defectDojo/index.js";
import { composePipelineEnvironments } from "../src/routers/defectDojo/pipelineEnvironments/compose.js";
import { readPipelineStages } from "../src/routers/defectDojo/pipelineEnvironments/facts.js";
import { outageClients, readRecorderSettings } from "./lib/defectDojoRecorder.js";
import { readKubeObjectsFile } from "./lib/kubeObjects.js";
import { writeFixtureJson } from "./lib/writeFixture.js";

const OUTPUT = resolve("../../apps/client/src/modules/platform/cdpipelines/pages/details/__fixtures__/testbed.json");

const INPUT: PipelineEnvironmentsInput = { namespace: "krci", cdPipeline: "demo" };

const { url, token, k8sFile } = readRecorderSettings();
const defectDojo = new DefectDojoClient({ apiBaseURL: url, token, webBaseURL: ANSWER_ORIGIN });
const { notConfigured: notConfiguredClient, unreachable: unreachableClient } = outageClients();

const stages = await readPipelineStages(readKubeObjectsFile(k8sFile), INPUT);
if (stages.length === 0) {
  throw new Error(`The dump holds no Stage of the CDPipeline ${INPUT.cdPipeline}.`);
}

function describeAnswer(output: PipelineEnvironments): string {
  return output.state === "data"
    ? output.environments.map(({ stage, runtime }) => `${stage} ${runtime.state}`).join(", ")
    : output.state;
}

async function record(source: DefectDojoClient, name: string) {
  const output = await composePipelineEnvironments(source, stages);
  console.log(`${name}: ${describeAnswer(output)}`);
  return { input: INPUT, output };
}

const recorded = {
  pipeline: await record(defectDojo, INPUT.cdPipeline),
  notConfigured: await record(notConfiguredClient, "not configured"),
  unreachable: await record(unreachableClient, "unreachable"),
};

await writeFixtureJson(OUTPUT, recorded, [token, url]);
console.log(`Wrote ${OUTPUT}`);
