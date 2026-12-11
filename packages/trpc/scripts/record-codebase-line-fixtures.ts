/**
 * Records the Storybook data of the security card of the codebase Overview tab from the testbed.
 *
 * Writes apps/client/src/modules/platform/codebases/pages/details/components/Overview/__fixtures__/testbed.json: the
 * answers of `defectDojo.getCodebaseSecurityLine` for every Codebase of the namespace krci, composed by the server code
 * against the live DefectDojo of the testbed and the Codebase, CodebaseBranch, CodebaseImageStream, Stage and
 * Application objects of that namespace (a `kubectl get -o json` dump, read through the same code the procedure uses);
 * then DefectDojo not configured and DefectDojo at an address that refuses the connection, for the first Codebase.
 * It fails, writing nothing, when the answer of `getCodebaseFindings` for a Codebase, composed in the same run and
 * reduced by `securityLineLevelsSchema`, differs from its line.
 * The script fails when the output holds the token or the address it read from.
 *
 * Run from packages/trpc, with the portal's DefectDojo user (not staff, Product Type KubeRocketCI only):
 *   kubectl -n defectdojo port-forward svc/defectdojo-django <port>:80
 *   kubectl -n krci get codebase,codebasebranch,codebaseimagestream,stages.v2.edp.epam.com,applications.argoproj.io \
 *     -o json > "$TMPDIR/krci-objects.json"
 *   DEFECTDOJO_URL=http://localhost:<port> \
 *   DEFECTDOJO_TOKEN=$(kubectl -n krci get secret krci-portal-defectdojo -o jsonpath='{.data.token}' | base64 -d) \
 *     pnpm exec tsx scripts/record-codebase-line-fixtures.ts --k8s-file "$TMPDIR/krci-objects.json"
 * The host is localhost: DefectDojo answers 400 to 127.0.0.1.
 */
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { securityLineLevelsSchema, type CodebaseFindings, type CodebaseSecurityLine } from "@my-project/shared";
import { DefectDojoClient } from "../src/clients/defectDojo/index.js";
import { composeCodebaseFindings } from "../src/routers/defectDojo/codebaseFindings/compose.js";
import { readCodebaseFacts } from "../src/routers/defectDojo/codebaseFindings/facts.js";
import { composeCodebaseSecurityLine } from "../src/routers/defectDojo/codebaseFindings/line.js";
import { outageClients, readRecorderSettings } from "./lib/defectDojoRecorder.js";
import { readCodebaseNames, readKubeObjectsFile } from "./lib/kubeObjects.js";
import { writeFixtureJson } from "./lib/writeFixture.js";

const OUTPUT = resolve(
  "../../apps/client/src/modules/platform/codebases/pages/details/components/Overview/__fixtures__/testbed.json"
);

const NAMESPACE = "krci";

const { url, token, k8sFile } = readRecorderSettings();
const reader = readKubeObjectsFile(k8sFile);
const defectDojo = new DefectDojoClient({ apiBaseURL: url, token });

function describeLine(line: CodebaseSecurityLine): string {
  if (line.state !== "data") {
    return line.state;
  }
  const { code, image, runtime } = line.levels;
  const running = runtime.environments.flatMap(({ containers }) =>
    containers.filter(({ state }) => state === "running")
  );
  return `code ${code.scans.length} scans, image ${image.scans.length} scans, ${runtime.environments.length} Environments, ${running.length} running containers`;
}

function readsLikeTheTab(line: CodebaseSecurityLine, tab: CodebaseFindings): boolean {
  return line.state === "data" && tab.state === "data"
    ? isDeepStrictEqual(line.levels, securityLineLevelsSchema.parse(tab.levels))
    : line.state === tab.state;
}

const factsOf = await Promise.all(
  (await readCodebaseNames(reader, NAMESPACE)).map((name) => readCodebaseFacts(reader, { namespace: NAMESPACE, name }))
);

const codebases: Record<string, CodebaseSecurityLine> = {};
for (const facts of factsOf) {
  const line = await composeCodebaseSecurityLine(defectDojo, facts);
  if (!readsLikeTheTab(line, await composeCodebaseFindings(defectDojo, facts))) {
    console.error(`${facts.name}: the line differs from the answer of the tab reduced to its facts; nothing written`);
    process.exit(1);
  }
  codebases[facts.name] = line;
  console.log(`${facts.name}: ${describeLine(line)}, as the tab`);
}

const outage = outageClients();
const recorded = {
  codebases,
  notConfigured: await composeCodebaseSecurityLine(outage.notConfigured, factsOf[0]),
  unreachable: await composeCodebaseSecurityLine(outage.unreachable, factsOf[0]),
};
console.log(`not configured: ${recorded.notConfigured.state}, unreachable: ${recorded.unreachable.state}`);

await writeFixtureJson(OUTPUT, recorded, [token, url]);
console.log(`Wrote ${OUTPUT}`);
