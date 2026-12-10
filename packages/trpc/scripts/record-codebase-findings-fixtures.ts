/**
 * Records the Storybook data of the codebase "Security Findings" tab from the testbed.
 *
 * Writes apps/client/src/modules/platform/codebases/pages/details/components/SecurityFindingsTab/__fixtures__/testbed.json:
 * the answers of `defectDojo.getCodebaseFindings`, `defectDojo.getCodebaseBranchFindings` and
 * `defectDojo.getScanFindings`, composed by the server code
 * against the live DefectDojo of the testbed and the Codebase, CodebaseBranch, CodebaseImageStream, Stage and
 * Application objects of the namespace krci (a `kubectl get -o json` dump, read through the same code the
 * procedures use).
 *
 * Scenarios: the codebases test-go-app and krci-gitops as the testbed holds them (krci-gitops has no Application,
 * so no Environment); a codebase whose tags DefectDojo does not know (no scan data); DefectDojo not configured;
 * DefectDojo at an address that refuses the connection (unreachable). The DefectDojo address is written as
 * https://defectdojo.example.test in every link.
 * The script fails when the output holds the token or the address it read from.
 *
 * Pages of other branches recorded: every page at Code and at Image of a codebase that has other branches.
 *
 * Findings pages recorded, as the tab asks for them:
 * - every scan of a codebase, of its default branch and of its other branches, and every running container report
 *   (vulnerabilities and secrets): the first page;
 * - test-go-app also: the largest page of findings (`DEFECTDOJO_MAX_PAGE_SIZE`) that "Built vs running" groups by
 *   component, for the own-image CI scans and for the running VulnerabilityReports; for the own Trivy scan the
 *   Critical filter and the triaged findings; krci-gitops: the Critical filter of the own Trivy scan.
 *
 * Run from packages/trpc, with the portal's DefectDojo user (not staff, Product Type KubeRocketCI only):
 *   kubectl -n defectdojo port-forward svc/defectdojo-django <port>:80
 *   kubectl -n krci get codebase,codebasebranch,codebaseimagestream,stages.v2.edp.epam.com,applications.argoproj.io \
 *     -o json > "$TMPDIR/krci-objects.json"
 *   DEFECTDOJO_URL=http://localhost:<port> \
 *   DEFECTDOJO_TOKEN=$(kubectl -n krci get secret krci-portal-defectdojo -o jsonpath='{.data.token}' | base64 -d) \
 *     pnpm exec tsx scripts/record-codebase-findings-fixtures.ts --k8s-file "$TMPDIR/krci-objects.json"
 * The host is localhost: DefectDojo answers 400 to 127.0.0.1.
 */
import { resolve } from "node:path";
import {
  CODEBASE_SCAN_LEVELS,
  DEFECTDOJO_MAX_PAGE_SIZE,
  runtimeContainerRef,
  scanFindingsInputSchema,
  type CodebaseBranchFindings,
  type CodebaseBranchFindingsInput,
  type CodebaseFindings,
  type CodebaseScan,
  type ScanFindings,
  type ScanFindingsInput,
  type ScanRef,
} from "@my-project/shared";
import { ANSWER_ORIGIN } from "../src/clients/defectDojo/__fixtures__/answers.js";
import { DefectDojoClient } from "../src/clients/defectDojo/index.js";
import { composeCodebaseBranchFindings } from "../src/routers/defectDojo/codebaseFindings/branches.js";
import { composeCodebaseFindings, readScanFindings } from "../src/routers/defectDojo/codebaseFindings/compose.js";
import { readCodebaseFacts, type CodebaseFacts } from "../src/routers/defectDojo/codebaseFindings/facts.js";
import { outageClients, readRecorderSettings } from "./lib/defectDojoRecorder.js";
import { readKubeObjectsFile } from "./lib/kubeObjects.js";
import { writeFixtureJson } from "./lib/writeFixture.js";

const OUTPUT = resolve(
  "../../apps/client/src/modules/platform/codebases/pages/details/components/SecurityFindingsTab/__fixtures__/testbed.json"
);

const NAMESPACE = "krci";

const { url, token, k8sFile } = readRecorderSettings();
const reader = readKubeObjectsFile(k8sFile);

const defectDojo = new DefectDojoClient({ apiBaseURL: url, token, webBaseURL: ANSWER_ORIGIN });

/** One page of findings that the tab can open, with the input that asks for it. */
interface RecordedScanFindings {
  input: ScanFindingsInput;
  output: ScanFindings;
}

/** One page of other branches that the tab can open, with the input that asks for it. */
interface RecordedBranchFindings {
  input: CodebaseBranchFindingsInput;
  output: CodebaseBranchFindings;
}

interface RecordedCodebase {
  summary: CodebaseFindings;
  branchFindings: RecordedBranchFindings[];
  scanFindings: RecordedScanFindings[];
}

type Page = Omit<ScanFindingsInput, "namespace" | "name" | "scan">;

/** The page that "Built vs running" groups by component. */
const DRILL_DOWN_PAGE: Page = { page: 0, pageSize: DEFECTDOJO_MAX_PAGE_SIZE, showTriaged: false };

/** A scan or a container report that a row opens, and the pages of its findings to record. */
interface OpenedScan {
  ref: ScanRef;
  pages: Page[];
}

interface CodebasePages {
  /** More pages of a CI scan, after its first. */
  ciPages?: (scan: CodebaseScan) => Page[];
  /** The largest page for the own-image CI scans and the running VulnerabilityReports. */
  drillDown?: boolean;
}

function openedScansOf(
  summary: CodebaseFindings,
  branchFindings: readonly RecordedBranchFindings[],
  { ciPages = () => [], drillDown = false }: CodebasePages
): OpenedScan[] {
  if (summary.state !== "data") {
    return [];
  }

  const { code, image, runtime } = summary.levels;
  const branchScans = branchFindings.flatMap(({ output }) =>
    output.state === "data" ? output.branches.flatMap(({ scans }) => scans) : []
  );
  const ciScans = [
    ...[...code.scans, ...image.scans].map((scan) => ({
      ref: scan.ref,
      pages: [{}, ...ciPages(scan), ...(drillDown && scan.ownImage ? [DRILL_DOWN_PAGE] : [])],
    })),
    // A scan of another branch opens on its first page: "Built vs running" groups the default branch's own image.
    ...branchScans.map((scan) => ({ ref: scan.ref, pages: [{}] })),
  ];

  const containerReports = runtime.environments.flatMap((environment) =>
    environment.containers.flatMap((container): OpenedScan[] => {
      if (container.state !== "running") {
        return [];
      }
      return [
        ...(container.vulnerabilities
          ? [
              {
                ref: runtimeContainerRef(environment, container, "vulnerabilityreport"),
                pages: [{}, ...(drillDown ? [DRILL_DOWN_PAGE] : [])],
              },
            ]
          : []),
        ...(container.secrets
          ? [{ ref: runtimeContainerRef(environment, container, "exposedsecretreport"), pages: [{}] }]
          : []),
      ];
    })
  );

  return [...ciScans, ...containerReports];
}

function describeScan(scan: ScanRef): string {
  return scan.level === "runtime"
    ? `runtime ${scan.cdPipeline}/${scan.stage} ${scan.workload}/${scan.container} ${scan.reportKind}`
    : `${scan.level} ${scan.scanner} ${scan.image ?? ""}`;
}

async function recordScanFindings(facts: CodebaseFacts, input: ScanFindingsInput): Promise<RecordedScanFindings> {
  const output = await readScanFindings(defectDojo, facts, scanFindingsInputSchema.parse(input));
  const rows = output.state === "data" ? ` ${output.findings.length} of ${output.total}` : "";
  console.log(`${describeScan(input.scan)} (page size ${input.pageSize ?? "default"}): ${output.state}${rows}`);
  return { input, output };
}

/** Every page of the other branches of a codebase at Code and at Image. */
async function recordBranchFindings(facts: CodebaseFacts): Promise<RecordedBranchFindings[]> {
  const recorded: RecordedBranchFindings[] = [];
  for (const level of CODEBASE_SCAN_LEVELS) {
    for (let page = 0; ; page += 1) {
      const input = { namespace: NAMESPACE, name: facts.name, level, page };
      const output = await composeCodebaseBranchFindings(defectDojo, facts, input);
      const branches = output.state === "data" ? ` ${output.branches.length} branches` : "";
      console.log(`${facts.name} other branches, ${level} page ${page}: ${output.state}${branches}`);
      recorded.push({ input, output });
      if (output.state !== "data" || !output.hasMore) {
        break;
      }
    }
  }
  return recorded;
}

/** The summary of a codebase, its pages of other branches and the pages of findings that its rows open. */
async function recordCodebase(name: string, pages: CodebasePages = {}): Promise<RecordedCodebase> {
  const facts = await readCodebaseFacts(reader, { namespace: NAMESPACE, name });
  const summary = await composeCodebaseFindings(defectDojo, facts);
  if (summary.state === "data") {
    const { code, image, runtime } = summary.levels;
    const containers = runtime.environments.flatMap((environment) => environment.containers);
    console.log(
      `${name}: ${summary.state}, ${code.scans.length + image.scans.length} scans, ` +
        `${runtime.environments.length} Environments, ${containers.length} containers (runtime ${runtime.state})`
    );
  } else {
    console.log(`${name}: ${summary.state}`);
  }

  const branchFindings =
    summary.state === "data" && summary.otherBranches.length > 0 ? await recordBranchFindings(facts) : [];
  const scanFindings: RecordedScanFindings[] = [];
  for (const { ref, pages: refPages } of openedScansOf(summary, branchFindings, pages)) {
    for (const page of refPages) {
      scanFindings.push(await recordScanFindings(facts, { namespace: NAMESPACE, name, scan: ref, ...page }));
    }
  }
  return { summary, branchFindings, scanFindings };
}

const ownImageTrivy = (scan: CodebaseScan) => scan.ownImage && scan.ref.scanner === "Trivy Scan";

const testGoApp = await recordCodebase("test-go-app", {
  ciPages: (scan) => (ownImageTrivy(scan) ? [{ severity: "Critical" }, { showTriaged: true }] : []),
  drillDown: true,
});
// A filter that matches no finding.
const krciGitops = await recordCodebase("krci-gitops", {
  ciPages: (scan) => (ownImageTrivy(scan) ? [{ severity: "Critical" }] : []),
});

const facts = await readCodebaseFacts(reader, { namespace: NAMESPACE, name: "test-go-app" });
const outage = outageClients();
const notConfigured = await composeCodebaseFindings(outage.notConfigured, facts);
const unreachable = await composeCodebaseFindings(outage.unreachable, facts);
console.log(`not configured: ${notConfigured.state}, unreachable: ${unreachable.state}`);

const recorded = {
  testGoApp,
  krciGitops,
  notConfigured: { summary: notConfigured, branchFindings: [], scanFindings: [] },
  unreachable: { summary: unreachable, branchFindings: [], scanFindings: [] },
};

await writeFixtureJson(OUTPUT, recorded, [token, url]);
console.log(`Wrote ${OUTPUT}`);
