// SYNTHETIC data of the Findings Overview, derived from the recording (./seed.ts): the testbed lacks these states.
import {
  NO_FINDING_COUNTS,
  compareOverviewNamespaces,
  type OverviewCodebase,
  type OverviewNamespace,
  type SecurityOverview,
  type SecurityOverviewCodebases,
  type SeverityCounts,
} from "@my-project/shared";
import { recordedCodebases, recordedRuntimeData } from "./seed";

export const counts = (found: Partial<SeverityCounts>): SeverityCounts => ({ ...NO_FINDING_COUNTS, ...found });

type CodebasesData = Extract<SecurityOverviewCodebases, { state: "data" }>;

function codebasesData(): CodebasesData {
  const codebases = recordedCodebases("active");
  if (codebases.state !== "data") throw new Error("The Code and Image recording holds no data");
  return codebases;
}

/** The recording with the scans of each project changed by `change`, which may also add projects. */
function withProjects(change: (codebases: OverviewCodebase[]) => OverviewCodebase[]): CodebasesData {
  const data = codebasesData();
  return { ...data, codebases: change(data.codebases) };
}

function withScanCounts(
  project: string,
  match: (scan: OverviewCodebase["scans"][number]) => boolean,
  found: Partial<SeverityCounts>
) {
  return (codebases: OverviewCodebase[]) =>
    codebases.map((codebase) =>
      codebase.codebase !== project
        ? codebase
        : {
            ...codebase,
            scans: codebase.scans.map((scan) => (match(scan) ? { ...scan, counts: counts(found) } : scan)),
          }
    );
}

/** Every scan and every namespace product of the recording without an active finding. */
export function syntheticClean(): { runtime: SecurityOverview; codebases: SecurityOverviewCodebases } {
  const runtime = recordedRuntimeData();
  return {
    runtime: {
      ...runtime,
      namespaces: runtime.namespaces.map((row) =>
        row.product ? { ...row, product: { ...row.product, vulnerabilities: counts({}), secrets: counts({}) } } : row
      ),
    },
    codebases: withProjects((codebases) =>
      codebases.map((codebase) => ({
        ...codebase,
        scans: codebase.scans.map((scan) => ({ ...scan, counts: counts({}) })),
      }))
    ),
  };
}

/** The projects of the recording without a scan of their default branch, and no namespace product. */
export function syntheticNoScanData(): { runtime: SecurityOverview; codebases: SecurityOverviewCodebases } {
  return {
    runtime: { state: "noScanData" },
    codebases: withProjects((codebases) => codebases.map((codebase) => ({ ...codebase, scans: [] }))),
  };
}

/** The argocd namespace is managed by the platform but is no Environment: its row draws the Managed badge. */
export function syntheticManagedNamespace(): { runtime: SecurityOverview; codebases: SecurityOverviewCodebases } {
  const runtime = recordedRuntimeData();
  if (!runtime.namespaces.some((row) => row.namespace === "argocd" && !row.environment)) {
    throw new Error("The Runtime recording has no argocd namespace outside an Environment");
  }
  return {
    runtime: {
      ...runtime,
      namespaces: runtime.namespaces.map((row) => (row.namespace === "argocd" ? { ...row, managed: true } : row)),
    },
    codebases: codebasesData(),
  };
}

/** The Anchore Grype scan of busybox, a third-party image, is the most severe Grype scan of test-go-app. */
export function syntheticThirdPartyImage(): SecurityOverviewCodebases {
  return withProjects(
    withScanCounts("test-go-app", (scan) => scan.ref.scanner === "Anchore Grype" && scan.ownImage === false, {
      Critical: 2,
      High: 3,
    })
  );
}

/** Only the Semgrep JSON Report of test-go-app has a High finding at Code: one tool, named in the block header. */
export function syntheticOneToolAtCode(): SecurityOverviewCodebases {
  return withProjects(
    withScanCounts("test-go-app", (scan) => scan.ref.scanner === "Semgrep JSON Report", { High: 2, Medium: 1 })
  );
}

/** A codebase tag whose Codebase the caller cannot read: no default branch, no scans, counted in N only. */
export function syntheticUnknownProject(): SecurityOverviewCodebases {
  return withProjects((codebases) =>
    [...codebases, { codebase: "gone-app", known: false, defaultBranch: null, scans: [] }].sort((a, b) =>
      a.codebase.localeCompare(b.codebase)
    )
  );
}

/** About the volume of the core cluster, in namespace products and in projects. */
export const CORE_NAMESPACES = 30;
const CORE_PROJECTS = 24;

export function syntheticCoreVolume(): { runtime: SecurityOverview; codebases: SecurityOverviewCodebases } {
  const runtime = recordedRuntimeData();
  const namespaces: OverviewNamespace[] = Array.from({ length: CORE_NAMESPACES }, (_, index) => {
    const cluster = index < 20 ? "in-cluster" : "remote-cluster";
    const namespace = `team-${String(index + 1).padStart(2, "0")}-dev`;
    const own = index % 3 === 0;
    const notRunning = index === CORE_NAMESPACES - 1;
    return {
      cluster,
      namespace,
      environment: own ? { cdPipeline: `team-${index + 1}`, stage: "dev" } : null,
      managed: own,
      product: {
        url: `https://defectdojo.example.test/asset/${100 + index}`,
        vulnerabilities: counts({
          Critical: (index * 7) % 23,
          High: 40 + ((index * 37) % 160),
          Medium: 120 + ((index * 53) % 220),
          Low: 90 + ((index * 29) % 150),
          Info: 60 + ((index * 17) % 90),
        }),
        // Secrets only where an exposed-secrets scan is; no upload of an open test where none runs, as the server says.
        secrets: counts(index % 10 === 0 ? { High: 1 + (index % 3) } : {}),
        lastUpload: notRunning ? null : "2026-12-09T10:00:00Z",
        notRunning,
        secretsScanned: index % 2 === 0,
      },
    };
  });

  const template = codebasesData().codebases.find((codebase) => codebase.codebase === "test-go-app");
  if (!template) throw new Error("The Code and Image recording has no test-go-app");
  const codebases: OverviewCodebase[] = Array.from({ length: CORE_PROJECTS }, (_, index) => ({
    ...template,
    codebase: `service-${String(index + 1).padStart(2, "0")}`,
    scans: template.scans.map((scan, scanIndex) => ({
      ...scan,
      counts: counts({
        Critical: (index + scanIndex) % 4,
        High: (index * 3 + scanIndex) % 9,
        Medium: (index * 5 + scanIndex) % 13,
      }),
    })),
  }));

  return {
    runtime: {
      ...runtime,
      namespaces: namespaces.sort(compareOverviewNamespaces()),
      clusters: ["in-cluster", "remote-cluster"],
    },
    codebases: { state: "data", codebases },
  };
}
