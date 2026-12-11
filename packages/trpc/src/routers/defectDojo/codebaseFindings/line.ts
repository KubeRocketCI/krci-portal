import type { CodebaseSecurityLine, SecurityLineContainer, SeverityCounts } from "@my-project/shared";
import { outageOf } from "../../../clients/defectDojo/index.js";
import { countActive, countAll, readCodebaseTargets } from "./compose.js";
import type { CodebaseFacts } from "./facts.js";
import type { RuntimeContainerEntry, RuntimeReportTest } from "./runtime.js";
import type { ScanEntry } from "./scans.js";
import type { CodebaseFindingsSource } from "./source.js";

type ActiveCountOf = ReadonlyMap<number, SeverityCounts | null>;

/** The scans with their counts, in their order; a scan the client had no data for is left out, as on the tab. */
function countedScans(scans: readonly ScanEntry[], countOf: ActiveCountOf) {
  return scans.flatMap(({ ref, date, testId }) => {
    const counts = countOf.get(testId);
    return counts ? [{ ref, date, counts }] : [];
  });
}

function countedReport(report: RuntimeReportTest | null, countOf: ActiveCountOf) {
  const counts = report && countOf.get(report.testId);
  return counts ? { counts } : null;
}

function toLineContainer(entry: RuntimeContainerEntry, countOf: ActiveCountOf): SecurityLineContainer {
  const { workload, container } = entry;
  if (entry.state !== "running") {
    return { state: "notRunning", workload, container };
  }

  return {
    state: "running",
    workload,
    container,
    date: entry.date,
    vulnerabilities: countedReport(entry.vulnerabilities, countOf),
    secrets: countedReport(entry.secrets, countOf),
  };
}

/** The security line of a codebase: the reads of its "Security Findings" tab, the triaged findings left uncounted. */
export async function composeCodebaseSecurityLine(
  source: CodebaseFindingsSource,
  facts: CodebaseFacts
): Promise<CodebaseSecurityLine> {
  try {
    const { scans, environmentContainers, targets } = await readCodebaseTargets(source, facts);
    const countOf = await countAll(targets, ({ testId }) => countActive(source, testId));
    const counted = countedScans(scans, countOf);

    return {
      state: "data",
      levels: {
        code: { scans: counted.filter((scan) => scan.ref.level === "code") },
        image: { scans: counted.filter((scan) => scan.ref.level === "image") },
        runtime: {
          environments: environmentContainers.map(({ environment: { cdPipeline, stage }, containers }) => ({
            cdPipeline,
            stage,
            containers: containers.map((entry) => toLineContainer(entry, countOf)),
          })),
        },
      },
    };
  } catch (error) {
    return outageOf(error);
  }
}
