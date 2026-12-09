import {
  NO_FINDING_COUNTS,
  type CodebaseScanLevel,
  type OverviewCodebase,
  type OverviewNamespace,
  type OverviewScan,
  type SeverityCounts,
} from "@my-project/shared";
import { describe, expect, it } from "vitest";
import {
  blockShape,
  levelsInView,
  namespaceEntry,
  namespacesInView,
  projectEntry,
  projectsInView,
  runtimeBlock,
  scanLevelBlock,
  thirdPartyImage,
} from "./model";

const counts = (found: Partial<SeverityCounts>): SeverityCounts => ({ ...NO_FINDING_COUNTS, ...found });

const SEMGREP = "Semgrep JSON Report";
const GITLEAKS = "Gitleaks Scan";
const TRIVY = "Trivy Scan";
const GRYPE = "Anchore Grype";

function scan(
  level: CodebaseScanLevel,
  scanner: string,
  found: Partial<SeverityCounts>,
  {
    image = level === "image" ? "registry.example.test/app" : null,
    ownImage = true,
    date = "2026-12-01T10:00:00Z",
  } = {}
): OverviewScan {
  return {
    ref: { level, branch: "main", scanner, image },
    ownImage: level === "image" ? ownImage : false,
    version: "main-1",
    date,
    testUrl: `https://defectdojo.example.test/test/${scanner}`,
    counts: counts(found),
  };
}

function project(
  name: string,
  scans: OverviewScan[],
  defaultBranch: string | null = "main"
): ReturnType<typeof projectEntry> {
  const codebase: OverviewCodebase = { codebase: name, known: defaultBranch !== null, defaultBranch, scans };
  return projectEntry(codebase);
}

function namespaceRow(
  name: string,
  {
    vulnerabilities = {},
    secrets = {},
    cluster = "in-cluster",
    product = true,
    lastUpload = "2026-12-01T10:00:00Z" as string | null,
    notRunning = false,
    secretsScanned = true,
  }: {
    vulnerabilities?: Partial<SeverityCounts>;
    secrets?: Partial<SeverityCounts>;
    cluster?: string;
    product?: boolean;
    lastUpload?: string | null;
    notRunning?: boolean;
    secretsScanned?: boolean;
  } = {}
): OverviewNamespace {
  return {
    cluster,
    namespace: name,
    environment: null,
    managed: false,
    product: product
      ? {
          url: `https://defectdojo.example.test/asset/${name}`,
          vulnerabilities: counts(vulnerabilities),
          secrets: counts(secrets),
          lastUpload,
          notRunning,
          secretsScanned,
        }
      : null,
  };
}

const namespace = (...args: Parameters<typeof namespaceRow>) =>
  namespaceEntry(namespaceRow(...args), { withCluster: false, secretsTruncated: false });

describe("projectEntry: a project judged by the scans of its default branch", () => {
  it("takes at each level its most severe scan, never a sum of scans", () => {
    const entry = project("web", [
      scan("image", TRIVY, { Critical: 1, High: 2 }),
      scan("image", GRYPE, { Critical: 1, High: 1 }),
      scan("code", SEMGREP, {}),
    ]);

    expect(entry.verdicts.image).toMatchObject({ state: "data", worst: { severity: "Critical", count: 1 } });
    expect(entry.verdicts.code).toMatchObject({ state: "clean", worst: null });
  });

  it("judges Code by the more severe of its vulnerabilities and its exposed secrets", () => {
    const entry = project("web", [scan("code", SEMGREP, { High: 4 }), scan("code", GITLEAKS, { Critical: 1 })]);

    expect(entry.verdicts.code?.worst).toEqual({ kind: "secrets", severity: "Critical", count: 1 });
  });

  it("keeps the own image before a third-party one of equal counts, as the answer orders them", () => {
    const own = scan("image", TRIVY, { High: 1 });
    const busybox = scan("image", TRIVY, { High: 1 }, { image: "busybox", ownImage: false });

    expect(project("web", [own, busybox]).verdicts.image?.vulnerabilities?.ref).toBe(own);
  });

  it("is no scan data at a level without a scan, and has no verdict without a default branch", () => {
    expect(project("web", [scan("code", SEMGREP, {})]).verdicts.image).toMatchObject({ state: "noScanData" });
    expect(project("gone", [], null).verdicts).toEqual({ code: null, image: null });
  });

  it("last uploaded at each level with its newest scan of that level, which the Projects tab takes for the levels in view", () => {
    const entry = project("web", [
      scan("code", SEMGREP, {}, { date: "2026-12-03T10:00:00Z" }),
      scan("image", TRIVY, {}, { date: "2026-12-02T10:00:00Z" }),
    ]);

    expect(entry.verdicts.code?.lastUpload).toBe("2026-12-03T10:00:00Z");
    expect(entry.verdicts.image?.lastUpload).toBe("2026-12-02T10:00:00Z");
  });
});

describe("namespaceEntry: a namespace judged by the more severe of its vulnerabilities and its exposed secrets", () => {
  it("takes a Critical secret over a High vulnerability", () => {
    expect(namespace("demo-dev", { vulnerabilities: { High: 3 }, secrets: { Critical: 1 } }).verdict.worst).toEqual({
      kind: "secrets",
      severity: "Critical",
      count: 1,
    });
  });

  it("has no secrets part without an exposed-secrets scan", () => {
    expect(namespace("qa", { vulnerabilities: { High: 1 }, secretsScanned: false }).verdict.secrets).toBeNull();
  });

  it("is Not running when every runtime test is closed, and no scan data without a product or a runtime test", () => {
    expect(namespace("old", { notRunning: true, lastUpload: null }).verdict.state).toBe("notRunning");
    expect(namespace("prod", { product: false }).verdict.state).toBe("noScanData");
    expect(namespace("empty", { lastUpload: null }).verdict.state).toBe("noScanData");
  });

  it("is named by its cluster and namespace when the scope holds more than one cluster", () => {
    const named = (withCluster: boolean) =>
      namespaceEntry(namespaceRow("argocd"), { withCluster, secretsTruncated: false }).name;

    expect(named(true)).toBe("in-cluster / argocd");
    expect(named(false)).toBe("argocd");
  });
});

describe("scanLevelBlock: a Code or Image block", () => {
  const image = [
    project("test-go-app", [
      scan("image", TRIVY, { Critical: 1, High: 2 }),
      scan("image", GRYPE, { Critical: 1, High: 1 }),
      scan("image", GRYPE, { High: 3 }, { image: "busybox", ownImage: false }),
    ]),
    project("krci-gitops", [scan("image", TRIVY, { High: 1, Low: 1 })]),
    project("clean-app", [scan("image", TRIVY, { Low: 2 })]),
    project("idle-app", []),
    project("gone-app", [], null),
  ];

  it("counts each project once in K, though it has rows under two tools, and N counts every project in view", () => {
    const { summary, groups } = scanLevelBlock(image, "image");

    expect(summary).toMatchObject({ total: 5, attention: 2 });
    expect(groups.flatMap((group) => group.rows)).toHaveLength(3);
  });

  it("puts the projects in the buckets of their verdict; a project without a default branch is in none", () => {
    expect(scanLevelBlock(image, "image").summary.buckets).toEqual({
      Critical: 1,
      High: 1,
      Medium: 0,
      Low: 1,
      Info: 0,
      Clean: 0,
      "No scan data": 1,
      "Not running": 0,
    });
  });

  it("gives a sub-group to each tool with an attention row, in the order of the level, each ranked worst first", () => {
    const { groups } = scanLevelBlock(image, "image");

    expect(groups.map((group) => [group.tool, group.rows.map((row) => row.entry.name)])).toEqual([
      [TRIVY, ["test-go-app", "krci-gitops"]],
      [GRYPE, ["test-go-app"]],
    ]);
  });

  it("draws the bars of the block on one scale: the largest Critical plus High of its rows", () => {
    expect(scanLevelBlock(image, "image").scale).toBe(3);
  });

  it("represents a project under a tool by that tool's most severe scan of the default branch", () => {
    const grype = scanLevelBlock(image, "image").groups[1];

    expect(grype.rows[0].part.counts).toEqual(counts({ Critical: 1, High: 1 }));
    expect(grype.rows[0].scan.ownImage).toBe(true);
  });

  it("names one tool, or none, when only one tool or none has an attention row", () => {
    const oneTool = scanLevelBlock(
      [project("web", [scan("code", SEMGREP, { High: 1 }), scan("code", GITLEAKS, {})])],
      "code"
    );
    const noTool = scanLevelBlock([project("web", [scan("code", SEMGREP, {}), scan("code", GITLEAKS, {})])], "code");

    expect(oneTool.groups.map((group) => group.tool)).toEqual([SEMGREP]);
    expect(noTool.groups).toEqual([]);
  });

  it("ranks by the worst severity, then its count, then the next severities, then the name", () => {
    const ranked = scanLevelBlock(
      [
        project("b-high", [scan("code", SEMGREP, { High: 9 })]),
        project("a-critical", [scan("code", SEMGREP, { Critical: 1 })]),
        project("c-critical-more", [scan("code", SEMGREP, { Critical: 2 })]),
        project("a-high", [scan("code", SEMGREP, { High: 9 })]),
      ],
      "code"
    );

    expect(ranked.groups[0].rows.map((row) => row.entry.name)).toEqual([
      "c-critical-more",
      "a-critical",
      "a-high",
      "b-high",
    ]);
  });

  it("shows the first five rows of a sub-group", () => {
    const six = Array.from({ length: 6 }, (_, index) =>
      project(`p${index}`, [scan("code", SEMGREP, { High: 10 - index })])
    );
    const [group] = scanLevelBlock(six, "code").groups;

    expect(group.rows.map((row) => row.entry.name)).toEqual(["p0", "p1", "p2", "p3", "p4"]);
  });
});

describe("runtimeBlock: the Runtime block", () => {
  const rows = [
    namespace("argocd", { vulnerabilities: { Critical: 15, High: 180 } }),
    namespace("krci", { vulnerabilities: { Critical: 9, High: 186 } }),
    namespace("krci-other-dev", { vulnerabilities: { Critical: 9, High: 9 }, secretsScanned: false }),
    namespace("krci-demo-dev", { vulnerabilities: { Critical: 3, High: 4 }, secrets: { Critical: 1, High: 1 } }),
    namespace("krci-demo-qa", { vulnerabilities: { Critical: 1, High: 1 } }),
    namespace("krci-security", { vulnerabilities: { High: 2 } }),
    namespace("krci-demo-prod", { vulnerabilities: { High: 2, Medium: 1 } }),
    namespace("krci-csdgfs-dev", { product: false }),
    namespace("stopped", { notRunning: true, lastUpload: null }),
  ];

  it("ranks the namespaces that need attention and shows the first five", () => {
    const block = runtimeBlock(rows, false);

    expect(block.rows.map((row) => row.name)).toEqual([
      "argocd",
      "krci",
      "krci-other-dev",
      "krci-demo-dev",
      "krci-demo-qa",
    ]);
    expect(block.summary).toMatchObject({ total: 9, attention: 7 });
    expect(block.summary.buckets).toMatchObject({ Critical: 5, High: 2, "No scan data": 1, "Not running": 1 });
  });

  it("ranks more Medium findings first of two equal High counts", () => {
    const [security, prod] = [rows[5], rows[6]];

    expect(runtimeBlock([security, prod], false).rows.map((row) => row.name)).toEqual([
      "krci-demo-prod",
      "krci-security",
    ]);
  });

  it("draws the bars of its rows on the scale of the largest Critical plus High vulnerabilities shown", () => {
    expect(runtimeBlock(rows, false).scale).toBe(195);
  });

  it("adds the exposed secrets of the namespaces for its figure, with a plus when the list was cut", () => {
    expect(runtimeBlock(rows, false).secrets).toEqual({ count: 2, truncated: false });
    expect(runtimeBlock(rows, true).secrets).toEqual({ count: 2, truncated: true });
  });

  it("puts a namespace whose only Critical or High finding is a secret among the rows", () => {
    const block = runtimeBlock([namespace("vault", { vulnerabilities: { Low: 1 }, secrets: { High: 1 } })], false);

    expect(block.rows.map((row) => row.name)).toEqual(["vault"]);
  });

  it("keeps a namespace without a Critical or High finding out of the rows", () => {
    const block = runtimeBlock(
      [
        namespace("medium", { vulnerabilities: { Medium: 3, Low: 1 } }),
        namespace("clean"),
        namespace("no-data", { product: false }),
        namespace("stopped", { notRunning: true, lastUpload: null }),
        namespace("high", { vulnerabilities: { High: 2 } }),
      ],
      false
    );

    expect(block.rows.map((row) => row.name)).toEqual(["high"]);
  });
});

describe("blockShape: what a block shows", () => {
  it("is the rows with an attention row, one line without one, no scan data without a verdict, no match without an entity", () => {
    const projects = (...entries: ReturnType<typeof project>[]) => scanLevelBlock(entries, "code").summary;

    expect(blockShape(projects(project("web", [scan("code", SEMGREP, { High: 1 })])))).toBe("rows");
    expect(blockShape(projects(project("web", [scan("code", SEMGREP, { Low: 1 })])))).toBe("line");
    expect(blockShape(projects(project("web", []), project("gone", [], null)))).toBe("noScanData");
    expect(blockShape(projects())).toBe("noMatch");
  });

  it("is one line when no project in view has a default branch: the Projects tab says so per project", () => {
    expect(blockShape(scanLevelBlock([project("gone", [], null)], "code").summary)).toBe("line");
  });

  it("is one line when every namespace stopped: Not running is a figure of the line, not a lack of data", () => {
    expect(blockShape(runtimeBlock([namespace("old", { notRunning: true, lastUpload: null })], false).summary)).toBe(
      "line"
    );
  });
});

describe("thirdPartyImage: the image a row names", () => {
  it("is the image of a scan that is not the project's own, and none for an own or unknown image", () => {
    expect(thirdPartyImage(scan("image", TRIVY, {}, { image: "busybox", ownImage: false }))).toBe("busybox");
    expect(thirdPartyImage(scan("image", TRIVY, {}))).toBeNull();
    expect(thirdPartyImage({ ...scan("image", TRIVY, {}), ownImage: null })).toBeNull();
  });
});

describe("the filters of the page", () => {
  it("keep the levels of the Level in view, Code before Image", () => {
    expect(levelsInView("all")).toEqual({ scanLevels: ["code", "image"], runtime: true });
    expect(levelsInView("image")).toEqual({ scanLevels: ["image"], runtime: false });
    expect(levelsInView("runtime")).toEqual({ scanLevels: [], runtime: true });
  });

  it("keep the namespaces of the clusters in view, the picked one, and under a severity those that have it", () => {
    const rows = [
      namespaceRow("argocd", { vulnerabilities: { High: 1 } }),
      namespaceRow("krci", { vulnerabilities: { Low: 1 } }),
      namespaceRow("demo-prod", { cluster: "remote-cluster", vulnerabilities: { High: 2 } }),
    ];
    const names = (kept: OverviewNamespace[]) => kept.map((row) => row.namespace);

    expect(names(namespacesInView(rows, { clusters: ["in-cluster"] }))).toEqual(["argocd", "krci"]);
    expect(names(namespacesInView(rows, { clusters: ["in-cluster"], namespace: "krci" }))).toEqual(["krci"]);
    expect(names(namespacesInView(rows, { clusters: ["in-cluster", "remote-cluster"], severity: "High" }))).toEqual([
      "argocd",
      "demo-prod",
    ]);
  });

  it("count under a severity what the verdict counts: no namespace that does not run, no secrets without their scan", () => {
    const rows = [
      namespaceRow("stopped", { vulnerabilities: { Critical: 1 }, notRunning: true, lastUpload: null }),
      namespaceRow("unscanned", { secrets: { Critical: 1 }, secretsScanned: false }),
      namespaceRow("vault", { secrets: { Critical: 1 } }),
    ];

    expect(
      namespacesInView(rows, { clusters: ["in-cluster"], severity: "Critical" }).map((row) => row.namespace)
    ).toEqual(["vault"]);
  });

  it("keep the picked project, and under a severity the projects with a scan of the levels in view that has it", () => {
    const entries = [
      project("web", [scan("code", SEMGREP, { High: 1 })]),
      project("api", [scan("image", TRIVY, { High: 1 })]),
      project("idle", []),
    ];
    const names = (kept: ReturnType<typeof project>[]) => kept.map((entry) => entry.name);

    expect(names(projectsInView(entries, { levels: ["code", "image"] }))).toEqual(["web", "api", "idle"]);
    expect(names(projectsInView(entries, { levels: ["code", "image"], codebase: "api" }))).toEqual(["api"]);
    expect(names(projectsInView(entries, { levels: ["code"], severity: "High" }))).toEqual(["web"]);
  });
});
